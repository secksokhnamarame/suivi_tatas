import time
import math
import random
import threading
import requests
import os
from dotenv import load_dotenv, find_dotenv

load_dotenv(find_dotenv())

URL_API      = "http://localhost:8000/api/data/"
API_KEY      = os.getenv("API_KEY")
CAPACITE_MAX = 50
INTERVALLE   = 10                       

TATAS = [
    {"id": "TATA-01", "lat": 14.6937, "lon": -17.4441, "plafond": 28},  # leger
    {"id": "TATA-02", "lat": 14.7100, "lon": -17.4600, "plafond": 48},  # charge
    {"id": "TATA-03", "lat": 14.6750, "lon": -17.4300, "plafond": 58},  # pointe
]

arret = threading.Event()
verrou_print = threading.Lock()


def calculer_statut_bord(passagers, capacite):
    taux = (passagers * 100) // capacite
    if taux < 50:
        return "vide", taux
    elif taux < 80:
        return "moyen", taux
    elif taux <= 100:
        return "plein", taux
    else:
        return "surcharge", taux


def afficher(message):
    with verrou_print:
        print(message)


def simuler_un_tata(config):
    tata_id = config["id"]
    plafond = config["plafond"]
    lat = config["lat"]
    lon = config["lon"]
    cap = random.uniform(0, 360)
    vitesse = 0.0
    passagers = 0
    headers = {"X-API-KEY": API_KEY}

    afficher(f"-> Demarrage {tata_id} (plafond {plafond} passagers)")

    while not arret.is_set():
        cap = (cap + random.uniform(-25, 25)) % 360
        vitesse = max(0.0, min(40.0, vitesse + random.uniform(-8, 8)))
        pas = (vitesse / 40.0) * 0.0008
        lat += pas * math.cos(math.radians(cap))
        lon += pas * math.sin(math.radians(cap))

        passagers += random.randint(-6, 8)
        passagers = max(0, min(passagers, plafond))

        statut_bord, taux = calculer_statut_bord(passagers, CAPACITE_MAX)
        trame = {
            "tata_id": tata_id,
            "latitude": round(lat, 6),
            "longitude": round(lon, 6),
            "vitesse": round(vitesse, 1),
            "passagers_bord": passagers,
            "statut_bord": statut_bord,
            "statut_envoi": "temps_reel",
        }

        try:
            reponse = requests.post(URL_API, json=trame, headers=headers, timeout=5)
            if reponse.status_code in (200, 201):
                afficher(f"[{tata_id}] OK {reponse.status_code} — "
                         f"{passagers:>2}/{CAPACITE_MAX} ({taux:>3}% {statut_bord:<9}) "
                         f"v={trame['vitesse']} km/h")
            elif reponse.status_code == 404:
                afficher(f"[{tata_id}] 404 — ce tata n'existe pas en base. Cree-le dans /admin")
            elif reponse.status_code == 403:
                afficher(f"[{tata_id}] 403 — X-API-KEY refusee (verifie API_KEY)")
            else:
                afficher(f"[{tata_id}] {reponse.status_code} — {reponse.text}")
        except requests.exceptions.ConnectionError:
            afficher(f"[{tata_id}] Serveur injoignable (lance python manage.py runserver)")
        except requests.exceptions.Timeout:
            afficher(f"[{tata_id}] Timeout serveur")

        arret.wait(INTERVALLE)


def main():
    afficher(f"Simulation de {len(TATAS)} tatas en parallele — Ctrl+C pour arreter\n")

    threads = []
    for config in TATAS:
        t = threading.Thread(target=simuler_un_tata, args=(config,), daemon=True)
        t.start()
        threads.append(t)
        time.sleep(0.5)  

    try:
        while not arret.is_set():
            time.sleep(0.5)
    except KeyboardInterrupt:
        afficher("\nArret demande, fermeture des threads...")
        arret.set()

    for t in threads:
        t.join(timeout=2)
    afficher("Simulation arretee.")


if __name__ == "__main__":
    main()