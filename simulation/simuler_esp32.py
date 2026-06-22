import sys
import time
import random
import requests
import math
import os
from dotenv import load_dotenv, find_dotenv

load_dotenv(find_dotenv())

URL_API      = "http://localhost:8000/api/data/"
API_KEY      = os.getenv("API_KEY")
CAPACITE_MAX = 50                        
INTERVALLE   = 10                        


LAT_DEPART = 14.6937
LON_DEPART = -17.4441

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

class TataSimule:
    def __init__(self, tata_id, mode):
        self.tata_id = tata_id
        self.mode = mode                 
        self.lat = LAT_DEPART
        self.lon = LON_DEPART
        self.cap = random.uniform(0, 360) 
        self.vitesse = 0.0
        self.passagers = 0

    def deplacer(self):
        self.cap = (self.cap + random.uniform(-25, 25)) % 360

        self.vitesse = max(0.0, min(40.0, self.vitesse + random.uniform(-8, 8)))
        pas = (self.vitesse / 40.0) * 0.0008
        self.lat += pas * math.cos(math.radians(self.cap))
        self.lon += pas * math.sin(math.radians(self.cap))

    def varier_passagers(self):
        if self.mode == "surcharge":
            self.passagers = random.randint(CAPACITE_MAX + 1, CAPACITE_MAX + 8)
        else:
            variation = random.randint(-6, 8)   
            self.passagers += variation
            self.passagers = max(0, min(self.passagers, CAPACITE_MAX + 5))

    def construire_trame(self):
        statut_bord, taux = calculer_statut_bord(self.passagers, CAPACITE_MAX)
        return {
            "tata_id": self.tata_id,
            "latitude": round(self.lat, 6),
            "longitude": round(self.lon, 6),
            "vitesse": round(self.vitesse, 1),
            "passagers_bord": self.passagers,
            "statut_bord": statut_bord,
            "statut_envoi": "temps_reel",
        }, taux

def main():
    tata_id = sys.argv[1] if len(sys.argv) > 1 else "TATA-01"
    mode = "surcharge" if (len(sys.argv) > 2 and sys.argv[2] == "surcharge") else "normal"

    tata = TataSimule(tata_id, mode)
    headers = {"X-API-KEY": API_KEY}

    print(f"Simulation demarree pour {tata_id} (mode : {mode})")
    print(f"Envoi vers {URL_API} toutes les {INTERVALLE}s — Ctrl+C pour arreter\n")

    while True:
        tata.deplacer()
        tata.varier_passagers()
        trame, taux = tata.construire_trame()

        try:
            reponse = requests.post(URL_API, json=trame, headers=headers, timeout=5)

            if reponse.status_code in (200, 201):
                print(f"[OK {reponse.status_code}] {trame['passagers_bord']:>2}/{CAPACITE_MAX} pass. "
                      f"({taux:>3}% - {trame['statut_bord']:<9}) "
                      f"pos=({trame['latitude']}, {trame['longitude']}) "
                      f"v={trame['vitesse']} km/h")
            elif reponse.status_code == 403:
                print("[403 INTERDIT] X-API-KEY refusee. Verifie API_KEY dans ce script ET dans .env")
            elif reponse.status_code == 404:
                print(f"[404 INTROUVABLE] Le tata '{tata_id}' n'existe pas en base. Cree-le dans /admin")
            elif reponse.status_code == 400:
                print(f"[400 INVALIDE] Donnees rejetees par le serializer : {reponse.text}")
            else:
                print(f"[{reponse.status_code}] {reponse.text}")

        except requests.exceptions.ConnectionError:
            print("[ERREUR] Serveur injoignable. Lance d'abord : python manage.py runserver")
        except requests.exceptions.Timeout:
            print("[ERREUR] Le serveur met trop de temps a repondre (timeout)")

        time.sleep(INTERVALLE)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nSimulation arretee.")