#!/usr/bin/env python
"""
Simulation des positions et taux de remplissage des tatas.
Lance avec :  python simulation/simulate.py
              python simulation/simulate.py --intervalle 3   (toutes les 3 s)
"""

import os
import sys
import time
import random
import argparse

# --- Setup Django ---
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
# Racine du projet = dossier parent de simulation/
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import django
django.setup()

from tatas.models import Tata, DonneesTata


# ─────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────

def statut(passagers, capacite):
    taux = passagers / capacite * 100
    if taux < 50:   return 'vide'
    if taux < 80:   return 'moyen'
    if taux <= 100: return 'plein'
    return 'surcharge'


def interp(lat1, lon1, lat2, lon2, t):
    """Interpolation linéaire entre deux GPS, t ∈ [0, 1]."""
    return lat1 + (lat2 - lat1) * t, lon1 + (lon2 - lon1) * t


# ─────────────────────────────────────────────
# Initialisation de l'état de chaque tata
# ─────────────────────────────────────────────

def init_etats(tatas):
    etats = {}
    for tata in tatas:
        arrets = list(tata.ligne.ligne_arret.all().order_by('id'))
        etats[tata.tata_id] = {
            'arrets':    arrets,
            'segment':   random.randint(0, max(0, len(arrets) - 2)),
            'progress':  random.random(),
            'direction': random.choice([1, -1]),
            'passagers': random.randint(0, tata.capacite_max),
        }
    return etats


# ─────────────────────────────────────────────
# Calcul position GPS d'un tata
# ─────────────────────────────────────────────

def calculer_position(etat):
    arrets = etat['arrets']

    if len(arrets) < 2:
        # Pas d'arrêts définis → dérive aléatoire autour de Dakar
        lat = 14.6937 + random.uniform(-0.03, 0.03)
        lon = -17.4441 + random.uniform(-0.03, 0.03)
        return lat, lon

    # Avancer dans le segment courant
    avance = random.uniform(0.04, 0.18)
    etat['progress'] += avance

    if etat['progress'] >= 1.0:
        etat['progress'] = 0.0
        etat['segment'] += etat['direction']

        nb_seg = len(arrets) - 1

        if etat['segment'] >= nb_seg:
            etat['segment'] = nb_seg - 1
            etat['direction'] = -1
        elif etat['segment'] < 0:
            etat['segment'] = 0
            etat['direction'] = 1

    seg = etat['segment']
    t   = etat['progress']

    if etat['direction'] == 1:
        a = arrets[seg]
        b = arrets[min(seg + 1, len(arrets) - 1)]
    else:
        a = arrets[min(seg + 1, len(arrets) - 1)]
        b = arrets[seg]

    lat, lon = interp(a.latitude, a.longitude, b.latitude, b.longitude, t)

    # Légère variation pour simuler la route réelle (≈ 30 m)
    lat += random.uniform(-0.0003, 0.0003)
    lon += random.uniform(-0.0003, 0.0003)

    return lat, lon


# ─────────────────────────────────────────────
# Boucle principale
# ─────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description='Simulation tatas')
    parser.add_argument('--intervalle', type=float, default=5,
                        help='Secondes entre chaque tick (défaut: 5)')
    args = parser.parse_args()

    tatas = list(
        Tata.objects.filter(statut_tata='actif')
            .select_related('ligne')
            .prefetch_related('ligne__ligne_arret')
    )

    if not tatas:
        print("Aucun tata actif trouvé en base. Vérifiez la BDD.")
        sys.exit(1)

    print(f"Simulation démarrée — {len(tatas)} tata(s) | tick toutes les {args.intervalle} s")
    print("Ctrl+C pour arrêter.\n")

    etats = init_etats(tatas)
    tick  = 0

    while True:
        tick += 1
        nouvelles = []

        for tata in tatas:
            etat = etats[tata.tata_id]

            lat, lon = calculer_position(etat)

            # Faire varier les passagers graduellement (monte/descend aux arrêts)
            delta     = random.randint(-6, 9)
            passagers = max(0, min(tata.capacite_max + 15, etat['passagers'] + delta))
            etat['passagers'] = passagers

            vitesse = round(random.uniform(10, 55), 1)

            nouvelles.append(DonneesTata(
                tata=tata,
                latitude=lat,
                longitude=lon,
                vitesse=vitesse,
                passagers_bord=passagers,
                statut_bord=statut(passagers, tata.capacite_max),
                statut_envoi='temps_reel',
            ))

            symbole = {'vide': '🟢', 'moyen': '🟠', 'plein': '🔴', 'surcharge': '🚨'}.get(
                statut(passagers, tata.capacite_max), '⚪'
            )
            print(f"  {symbole} {tata.immatriculation:14} "
                  f"({lat:.5f}, {lon:.5f})  "
                  f"{passagers:3}/{tata.capacite_max} pass.  "
                  f"{vitesse} km/h")

        # Insertion groupée : une seule requête SQL
        DonneesTata.objects.bulk_create(nouvelles)

        print(f"[tick {tick:04d}] {len(nouvelles)} entrées insérées — "
              f"prochain tick dans {args.intervalle} s\n")

        time.sleep(args.intervalle)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print("\nSimulation arrêtée proprement.")
