from rest_framework.generics import (
    ListAPIView, RetrieveAPIView, CreateAPIView, UpdateAPIView,
    ListCreateAPIView, RetrieveUpdateDestroyAPIView,
)
from rest_framework.views import APIView
from .models import *
from django.shortcuts import get_object_or_404
from .serializers import (
    TataCarteSerializer, AlerteSerializer, DonneesTataSerializer,
    LigneSerializer, ArretSerializer, GestionArretSerializer,
    AdminGIESerializer, GIEGestionSerializer,
    GestionTataSerializer, ProprietaireGestionSerializer,
)
from .permissions import CleAPIPermission, EstSuperAdmin, EstAdminGIE, EstProprietaire
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError, PermissionDenied
from django.http import HttpResponse
import csv
import os
from django.utils import timezone
from django.conf import settings
from django.core.mail import send_mail
from datetime import timedelta
from django.db.models import Avg, Count, Max, Prefetch
from django.db.models.functions import TruncHour
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework import serializers as drf_serializers


class EmailOrUsernameTokenSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        credential = attrs.get(self.username_field, '').strip()
        if '@' in credential:
            try:
                user = Utilisateur.objects.get(email__iexact=credential)
                attrs[self.username_field] = user.username
            except Utilisateur.DoesNotExist:
                pass
        return super().validate(attrs)


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = EmailOrUsernameTokenSerializer


def filtrer_par_role(qs, user, champ_tata='tata'):
    """Restreint un queryset au périmètre de l'utilisateur selon son rôle.

    champ_tata : nom du champ FK vers Tata sur le modèle du queryset
    (ex. 'tata' pour DonneesTata/Alerte, à surcharger si différent).
    """
    if user.role == 'super_admin':
        return qs
    if user.role == 'admin_gie':
        try:
            gie = user.admingie.gie_admin
            return qs.filter(**{f'{champ_tata}__gie': gie})
        except Exception:
            return qs.none()
    if user.role == 'proprietaire':
        try:
            proprio = user.proprietaire
            return qs.filter(**{f'{champ_tata}__proprietaire': proprio})
        except Exception:
            return qs.none()
    # Rôle inconnu : aucun résultat par sécurité
    return qs.none()


class RecevoirDonneesView(CreateAPIView):
    serializer_class = DonneesTataSerializer
    permission_classes = [CleAPIPermission]

    def perform_create(self, serializer):
        tata = get_object_or_404(Tata, tata_id=self.request.data.get('tata_id'))
        donnee = serializer.save(tata=tata)
        statut_calcule = donnee.get_statut_remplissage()
        if donnee.statut_bord != statut_calcule:
            donnee.statut_bord = statut_calcule
            donnee.save(update_fields=['statut_bord'])
        if donnee.statut_bord == 'surcharge':
            cinq_minutes = timezone.now() - timedelta(minutes=5)
            alerte_recente = Alerte.objects.filter(
                tata=tata,
                type_alerte='surcharge',
                created_at__gte=cinq_minutes
            ).exists()
            if not alerte_recente:
                alerte = Alerte.objects.create(
                    tata=tata,
                    position=donnee,
                    type_alerte='surcharge'
                )
                self.envoyer_notification(alerte)

    def envoyer_notification(self, alerte):
        email_responsable = alerte.tata.gie.admin.email
        send_mail(
            subject=f'ALERTE {alerte.type_alerte.upper()} — {alerte.tata.tata_id}',
            message=f'''
            Alerte détectée sur {alerte.tata.tata_id}
            Type     : {alerte.get_description()}
            Position : {alerte.position.latitude}, {alerte.position.longitude}
            Heure    : {alerte.created_at}
                        ''',
            from_email='suivi.tatas@gmail.com',
            recipient_list=[email_responsable],
            fail_silently=True,
        )
            
class ListTatasView(ListAPIView):
    serializer_class = TataCarteSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        qs = Tata.objects.filter(
            statut_tata='actif'
        ).prefetch_related('donnees')          # ← ajouter cette ligne
        ligne_id = self.request.query_params.get('ligne')
        if ligne_id:
            qs = qs.filter(ligne__id=ligne_id)
        return qs
    
class DetailTataView(RetrieveAPIView):
    serializer_class = TataCarteSerializer
    permission_classes = [AllowAny]
    queryset = Tata.objects.all()
    lookup_field = 'tata_id'
    
class ListAlerteView(ListAPIView):
    serializer_class = AlerteSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self):
        qs = Alerte.objects.filter(statut_alerte='nouvelle')
        if self.request.query_params.get('type_alerte'):
            qs = qs.filter(type_alerte=self.request.query_params['type_alerte'])
        # Limite au périmètre de l'utilisateur connecté
        return filtrer_par_role(qs, self.request.user)
    
class TraiterAlerteView(UpdateAPIView):
    serializer_class = AlerteSerializer
    permission_classes = [IsAuthenticated]
    queryset = Alerte.objects.all()

    def perform_update(self, serializer):
        note = self.request.data.get('note', '')
        serializer.instance.marquer_traitee(
            utilisateur=self.request.user,
            note=note
        )

class PrendreEnChargeView(UpdateAPIView):
    serializer_class = AlerteSerializer
    permission_classes = [IsAuthenticated]
    queryset = Alerte.objects.all()

    def perform_update(self, serializer):
        serializer.instance.marquer_en_cours(
            utilisateur=self.request.user
        )
        
class StatistiqueView(APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request, *args, **kwargs):
        user = request.user
        hier = timezone.now() - timedelta(hours=24)
        cinq_minutes = timezone.now() - timedelta(minutes=5)

        # Périmètre de tatas selon le rôle
        tatas_qs = Tata.objects.all()
        gie = None
        if user.role == 'admin_gie':
            try:
                gie = user.admingie.gie_admin
                tatas_qs = tatas_qs.filter(gie=gie)
            except Exception:
                tatas_qs = Tata.objects.none()
        elif user.role == 'proprietaire':
            try:
                tatas_qs = tatas_qs.filter(proprietaire=user.proprietaire)
            except Exception:
                tatas_qs = Tata.objects.none()

        donnees_qs = DonneesTata.objects.filter(tata__in=tatas_qs)
        alertes_qs = Alerte.objects.filter(tata__in=tatas_qs)
        donnees_recentes = donnees_qs.filter(created_at__gte=hier)

        tatas_en_surcharge = donnees_qs.filter(
            statut_bord='surcharge'
        ).values('tata').distinct().count()

        taux_moyen = donnees_recentes.aggregate(
            moyenne=Avg('passagers_bord')
        )['moyenne'] or 0

        passagers_par_heure = donnees_recentes.annotate(
            heure=TruncHour('created_at')
        ).values('heure').annotate(
            moyenne=Avg('passagers_bord'),
            total=Count('id')
        ).order_by('heure')

        heures_de_pointe = [
            {'heure': str(h['heure']), 'moyenne_passagers': round(h['moyenne'], 1)}
            for h in passagers_par_heure
            if h['moyenne'] and h['moyenne'] >= 37
        ]

        alertes_par_type = alertes_qs.values('type_alerte').annotate(total=Count('id'))

        tatas_hors_ligne = tatas_qs.filter(
            statut_tata='actif'
        ).exclude(
            donnees__created_at__gte=cinq_minutes
        ).count()

        # Comptages globaux restreints selon le rôle
        if user.role == 'super_admin':
            total_gie = GIE.objects.count()
            total_proprietaires = Proprietaire.objects.count()
        elif user.role == 'admin_gie':
            total_gie = 1
            total_proprietaires = Proprietaire.objects.filter(gie=gie).count() if gie else 0
        else:  # proprietaire
            total_gie = 1
            total_proprietaires = 1

        return Response({
            'total_tatas':          tatas_qs.count(),
            'tatas_actifs':         tatas_qs.filter(statut_tata='actif').count(),
            'tatas_inactifs':       tatas_qs.filter(statut_tata='inactif').count(),
            'tatas_en_surcharge':   tatas_en_surcharge,
            'tatas_hors_ligne':     tatas_hors_ligne,
            'alertes_nouvelles':    alertes_qs.filter(statut_alerte='nouvelle').count(),
            'alertes_en_cours':     alertes_qs.filter(statut_alerte='en_cours').count(),
            'alertes_par_type':     list(alertes_par_type),
            'taux_moyen_passagers': round(taux_moyen, 1),
            'passagers_par_heure':  list(passagers_par_heure.values('heure', 'moyenne', 'total')),
            'heures_de_pointe':     heures_de_pointe,
            'total_gie':            total_gie,
            'total_proprietaires':  total_proprietaires,
        })

class HistoriqueView(ListAPIView):
    serializer_class = DonneesTataSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self):
        tata_id = self.request.query_params.get('tata_id')
        if not tata_id:
            raise ValidationError('tata_id est obligatoire')
        qs = DonneesTata.objects.filter(tata__tata_id=tata_id)
        date_debut = self.request.query_params.get('date_debut')
        date_fin = self.request.query_params.get('date_fin')
        if date_debut:
            qs = qs.filter(created_at__date__gte=date_debut)
        if date_fin:
            qs = qs.filter(created_at__date__lte=date_fin)
        # Limite au périmètre de l'utilisateur connecté
        return filtrer_par_role(qs, self.request.user)

class ExportCSV(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        # Filtres optionnels (mêmes que HistoriqueView)
        tata_id = request.query_params.get('tata_id')
        date_debut = request.query_params.get('date_debut')
        date_fin = request.query_params.get('date_fin')

        qs = DonneesTata.objects.select_related('tata').all()
        if tata_id:
            qs = qs.filter(tata__tata_id=tata_id)
        if date_debut:
            qs = qs.filter(created_at__date__gte=date_debut)
        if date_fin:
            qs = qs.filter(created_at__date__lte=date_fin)
        # Limite au périmètre de l'utilisateur connecté
        qs = filtrer_par_role(qs, request.user)

        entetes = ['tata_id', 'created_at', 'latitude', 'longitude',
                   'passagers_bord', 'statut_bord', 'statut_envoi']

        nom_fichier = f'export_{tata_id or "tous"}.csv'

        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename={nom_fichier}'
        writer = csv.writer(response)
        writer.writerow(entetes)

        archive = None
        fichier = None
        if settings.DEBUG:
            dossier = os.path.join(settings.BASE_DIR, 'exports')
            os.makedirs(dossier, exist_ok=True)
            fichier = open(os.path.join(dossier, nom_fichier), 'w',
                           newline='', encoding='utf-8')
            archive = csv.writer(fichier)
            archive.writerow(entetes)

        for d in qs:
            ligne = [d.tata.tata_id, d.created_at, d.latitude, d.longitude,
                     d.passagers_bord, d.statut_bord, d.statut_envoi]
            writer.writerow(ligne)
            if archive:
                archive.writerow(ligne)

        if fichier:
            fichier.close()

        return response

class ItineraireView(APIView):
    """
    Recherche d'itinéraires multi-lignes avec correspondances (style Dijkstra simplifié).
    Retourne jusqu'à 3 routes classées par distance croissante.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        from math import radians, sin, cos, sqrt, atan2

        depart_id  = request.query_params.get('depart')
        arrivee_id = request.query_params.get('arrivee')

        if not depart_id or not arrivee_id:
            return Response({'erreur': 'Paramètres depart et arrivee requis.'}, status=400)

        try:
            arret_dep = Arret.objects.select_related('ligne').get(pk=depart_id)
            arret_arr = Arret.objects.select_related('ligne').get(pk=arrivee_id)
        except Arret.DoesNotExist:
            return Response({'erreur': 'Arrêt introuvable.'}, status=404)

        # ── Helpers ──────────────────────────────────────────────────────────
        def hav(lat1, lon1, lat2, lon2):
            lat1, lon1, lat2, lon2 = map(radians, [lat1, lon1, lat2, lon2])
            dlat, dlon = lat2 - lat1, lon2 - lon1
            a = sin(dlat/2)**2 + cos(lat1)*cos(lat2)*sin(dlon/2)**2
            return 6371 * 2 * atan2(sqrt(a), sqrt(1-a))

        def dist_route(lst):
            if len(lst) < 2:
                return 0
            return round(sum(
                hav(lst[i].latitude, lst[i].longitude, lst[i+1].latitude, lst[i+1].longitude)
                for i in range(len(lst)-1)
            ), 2)

        def tatas_segment(ligne_obj, a_dep, a_arr):
            dist_da = hav(a_dep.latitude, a_dep.longitude, a_arr.latitude, a_arr.longitude)
            latest_ids = (
                DonneesTata.objects
                .filter(tata__ligne=ligne_obj, tata__statut_tata='actif')
                .values('tata_id').annotate(lid=Max('id')).values_list('lid', flat=True)
            )
            ordre = {'avant_depart': 0, 'en_route': 1, 'apres_arrivee': 2}
            res = []
            for d in DonneesTata.objects.filter(id__in=latest_ids).select_related('tata'):
                d_td = hav(d.latitude, d.longitude, a_dep.latitude, a_dep.longitude)
                d_ta = hav(d.latitude, d.longitude, a_arr.latitude, a_arr.longitude)
                prog = (d_td**2 + dist_da**2 - d_ta**2) / (2*dist_da**2) if dist_da > 0.01 else 0.5
                statut = 'avant_depart' if prog < 0 else ('en_route' if prog <= 1 else 'apres_arrivee')
                res.append({
                    'tata_id':             d.tata.tata_id,
                    'immatriculation':     d.tata.immatriculation,
                    'statut_bord':         d.statut_bord,
                    'passagers_bord':      d.passagers_bord,
                    'capacite_max':        d.tata.capacite_max,
                    'taux_remplissage':    round(d.calculer_taux_remplissage(), 1),
                    'eta_depart_minutes':  d.calculer_eta(a_dep),
                    'eta_arrivee_minutes': d.calculer_eta(a_arr),
                    'progression_pct':     max(0, min(100, round(prog*100))),
                    'statut_trajet':       statut,
                })
            res.sort(key=lambda t: (
                ordre[t['statut_trajet']],
                t['eta_depart_minutes'] is None,
                t['eta_depart_minutes'] or 0,
            ))
            return res

        def mk_seg(ligne_obj, a_dep, a_arr, arrets_list, tatas):
            return {
                'ligne':                  LigneSerializer(ligne_obj).data,
                'arret_depart':           ArretSerializer(a_dep).data,
                'arret_arrivee':          ArretSerializer(a_arr).data,
                'arrets_intermediaires':  [{'id': a.id, 'nom': a.nom_arret, 'lat': a.latitude, 'lng': a.longitude} for a in arrets_list[1:-1]],
                'tatas':                  tatas,
            }

        # ── Charger toutes les lignes avec leurs arrêts ordonnés ─────────────
        WALK_KM = 0.4
        toutes_lignes = list(Ligne.objects.prefetch_related(
            Prefetch('ligne_arret', queryset=Arret.objects.order_by('id'))
        ))
        arrets_by_ligne = {l.id: list(l.ligne_arret.all()) for l in toutes_lignes}

        # Index : arret.id → (ligne_id, position_dans_la_ligne)
        idx_map = {}
        for lid, arrets in arrets_by_ligne.items():
            for i, a in enumerate(arrets):
                idx_map[a.id] = (lid, i)

        dep_lid = arret_dep.ligne_id
        arr_lid = arret_arr.ligne_id
        dep_idx = idx_map.get(arret_dep.id, (None, None))[1]
        arr_idx = idx_map.get(arret_arr.id, (None, None))[1]

        routes = []

        # ── 1. Route directe (même ligne) ────────────────────────────────────
        if dep_lid == arr_lid and dep_idx is not None and arr_idx is not None and dep_idx != arr_idx:
            arrets = arrets_by_ligne[dep_lid]
            i1, i2 = min(dep_idx, arr_idx), max(dep_idx, arr_idx)
            subset = arrets[i1:i2+1]
            tatas = tatas_segment(arret_dep.ligne, arret_dep, arret_arr)
            routes.append({
                'type':         'direct',
                'distance_km':  dist_route(subset),
                'nb_arrets':    len(subset),
                'marche_km':    0,
                'segments':     [mk_seg(arret_dep.ligne, arret_dep, arret_arr, subset, tatas)],
            })

        # ── 2. Une correspondance : dep_ligne → arr_ligne ─────────────────────
        if dep_lid != arr_lid:
            dep_arrets = arrets_by_ligne.get(dep_lid, [])
            arr_arrets = arrets_by_ligne.get(arr_lid, [])
            candidates = []
            for i, s1 in enumerate(dep_arrets):
                if dep_idx is not None and i < dep_idx:
                    continue
                for j, s2 in enumerate(arr_arrets):
                    if arr_idx is not None and j > arr_idx:
                        continue
                    d_walk = hav(s1.latitude, s1.longitude, s2.latitude, s2.longitude)
                    if d_walk <= WALK_KM:
                        seg1 = dep_arrets[dep_idx:i+1] if dep_idx is not None else dep_arrets[:i+1]
                        seg2 = arr_arrets[j:arr_idx+1] if arr_idx is not None else arr_arrets[j:]
                        total = dist_route(seg1) + d_walk + dist_route(seg2)
                        candidates.append((total, round(d_walk, 3), s1, s2, seg1, seg2))
            candidates.sort(key=lambda x: x[0])
            for total, d_walk, s1, s2, seg1, seg2 in candidates[:2]:
                t1 = tatas_segment(arret_dep.ligne, arret_dep, s1)
                t2 = tatas_segment(arret_arr.ligne, s2, arret_arr)
                routes.append({
                    'type':        'correspondance',
                    'distance_km': round(total, 2),
                    'nb_arrets':   len(seg1) + len(seg2),
                    'marche_km':   d_walk,
                    'segments':    [
                        mk_seg(arret_dep.ligne, arret_dep, s1, seg1, t1),
                        mk_seg(arret_arr.ligne, s2, arret_arr, seg2, t2),
                    ],
                })

        # ── 3. Via une ligne intermédiaire (hub) ──────────────────────────────
        if len(routes) < 3:
            for ligne in toutes_lignes:
                if ligne.id in (dep_lid, arr_lid):
                    continue
                mid = arrets_by_ligne[ligne.id]
                for k, ms in enumerate(mid):
                    d_in = hav(arret_dep.latitude, arret_dep.longitude, ms.latitude, ms.longitude)
                    if d_in > WALK_KM:
                        continue
                    for m, me in enumerate(mid):
                        if m <= k:
                            continue
                        d_out = hav(me.latitude, me.longitude, arret_arr.latitude, arret_arr.longitude)
                        if d_out > WALK_KM:
                            continue
                        seg_mid = mid[k:m+1]
                        total = d_in + dist_route(seg_mid) + d_out
                        t_mid = tatas_segment(ligne, ms, me)
                        routes.append({
                            'type':        'correspondance',
                            'distance_km': round(total, 2),
                            'nb_arrets':   len(seg_mid),
                            'marche_km':   round(d_in + d_out, 3),
                            'segments':    [mk_seg(ligne, ms, me, seg_mid, t_mid)],
                        })
                        if len(routes) >= 3:
                            break
                    if len(routes) >= 3:
                        break
                if len(routes) >= 3:
                    break

        routes.sort(key=lambda r: r['distance_km'])
        routes = routes[:3]

        if not routes:
            return Response({'erreur': 'Aucun itinéraire trouvé. Essayez des arrêts plus proches d\'une ligne ou d\'un point de correspondance.'})

        return Response({
            'arret_depart':  ArretSerializer(arret_dep).data,
            'arret_arrivee': ArretSerializer(arret_arr).data,
            'routes':        routes,
        })


# ─── CRUD AdminGIE — réservé super_admin ─────────────────────────────────────

class ListCreateAdminGIEView(ListCreateAPIView):
    """Liste tous les AdminGIE et permet d'en créer un nouveau."""
    serializer_class = AdminGIESerializer
    permission_classes = [EstSuperAdmin]
    queryset = AdminGIE.objects.all()


class RetrieveUpdateDestroyAdminGIEView(RetrieveUpdateDestroyAPIView):
    """Consulte, modifie ou supprime un AdminGIE par son id."""
    serializer_class = AdminGIESerializer
    permission_classes = [EstSuperAdmin]
    queryset = AdminGIE.objects.all()


# ─── CRUD GIE — réservé super_admin ──────────────────────────────────────────

class ListCreateGIEView(ListCreateAPIView):
    """Liste tous les GIE et permet d'en créer un nouveau."""
    serializer_class = GIEGestionSerializer
    permission_classes = [EstSuperAdmin]
    queryset = GIE.objects.all()


class RetrieveUpdateDestroyGIEView(RetrieveUpdateDestroyAPIView):
    """Consulte, modifie ou supprime un GIE par son id."""
    serializer_class = GIEGestionSerializer
    permission_classes = [EstSuperAdmin]
    queryset = GIE.objects.all()


# ─── CRUD Tata gestion — réservé admin_gie ───────────────────────────────────

class ListCreateGestionTataView(ListCreateAPIView):
    """Liste les tatas du GIE de l'admin connecté et permet d'en créer un."""
    serializer_class = GestionTataSerializer
    permission_classes = [EstAdminGIE]

    def get_queryset(self):
        try:
            gie = self.request.user.admingie.gie_admin
            return Tata.objects.filter(gie=gie)
        except Exception:
            return Tata.objects.none()

    def perform_create(self, serializer):
        try:
            gie = self.request.user.admingie.gie_admin
        except Exception:
            raise PermissionDenied("Impossible de déterminer le GIE de l'admin connecté.")
        # Le GIE est forcé côté serveur, jamais fourni par le client
        serializer.save(gie=gie)


class RetrieveUpdateDestroyGestionTataView(RetrieveUpdateDestroyAPIView):
    """Consulte, modifie ou supprime un tata du GIE de l'admin connecté."""
    serializer_class = GestionTataSerializer
    permission_classes = [EstAdminGIE]
    lookup_field = 'tata_id'

    def get_queryset(self):
        try:
            gie = self.request.user.admingie.gie_admin
            return Tata.objects.filter(gie=gie)
        except Exception:
            return Tata.objects.none()


# ─── Mes tatas — réservé proprietaire ───────────────────────────────────────

class MesTatasView(ListAPIView):
    """Retourne les tatas appartenant au propriétaire connecté."""
    serializer_class = TataCarteSerializer
    permission_classes = [EstProprietaire]

    def get_queryset(self):
        try:
            return Tata.objects.filter(
                proprietaire=self.request.user.proprietaire
            ).prefetch_related('donnees')
        except Exception:
            return Tata.objects.none()


# ─── CRUD Propriétaire — réservé admin_gie ───────────────────────────────────

class ListCreateProprietaireView(ListCreateAPIView):
    """Liste les propriétaires du GIE de l'admin connecté et permet d'en créer un."""
    serializer_class = ProprietaireGestionSerializer
    permission_classes = [EstAdminGIE]

    def get_queryset(self):
        try:
            gie = self.request.user.admingie.gie_admin
            return Proprietaire.objects.filter(gie=gie)
        except Exception:
            return Proprietaire.objects.none()

    def perform_create(self, serializer):
        try:
            gie = self.request.user.admingie.gie_admin
        except Exception:
            raise PermissionDenied("Impossible de déterminer le GIE de l'admin connecté.")
        serializer.save(gie=gie)


class RetrieveUpdateDestroyProprietaireView(RetrieveUpdateDestroyAPIView):
    """Consulte, modifie ou supprime un propriétaire du GIE de l'admin connecté."""
    serializer_class = ProprietaireGestionSerializer
    permission_classes = [EstAdminGIE]

    def get_queryset(self):
        try:
            gie = self.request.user.admingie.gie_admin
            return Proprietaire.objects.filter(gie=gie)
        except Exception:
            return Proprietaire.objects.none()


# ─── Vue profil connecté ──────────────────────────────────────────────────────

class UtilisateurConnecteView(APIView):
    """Retourne les infos de l'utilisateur actuellement connecté."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        gie_data = None

        try:
            if user.role == 'admin_gie':
                gie = user.admingie.gie_admin
                gie_data = {'id': gie.id, 'nom_gie': gie.nom_gie}
            elif user.role == 'proprietaire':
                gie = user.proprietaire.gie
                gie_data = {'id': gie.id, 'nom_gie': gie.nom_gie}
        except Exception:
            gie_data = None

        return Response({
    'username':     user.username,
    'first_name':   user.first_name,
    'email':        user.email,
    'is_superuser': user.is_superuser,
    'is_staff':     user.is_staff,
    'role':         getattr(user, 'role', 'super_admin' if user.is_superuser else 'inconnu'),
    'gie':          gie_data,
    'gie_nom':      gie_data['nom_gie'] if gie_data else None,
})


class ListLignesView(ListAPIView):
    serializer_class = LigneSerializer
    permission_classes = [AllowAny]
    queryset = Ligne.objects.prefetch_related('ligne_arret').all()


class ListCreateGestionLigneView(ListCreateAPIView):
    serializer_class = LigneSerializer
    permission_classes = [IsAuthenticated, EstSuperAdmin]
    queryset = Ligne.objects.prefetch_related('ligne_arret').all()


class RetrieveUpdateDestroyGestionLigneView(RetrieveUpdateDestroyAPIView):
    serializer_class = LigneSerializer
    permission_classes = [IsAuthenticated, EstSuperAdmin]
    queryset = Ligne.objects.prefetch_related('ligne_arret').all()


class ListCreateGestionArretView(ListCreateAPIView):
    serializer_class = GestionArretSerializer
    permission_classes = [IsAuthenticated, EstSuperAdmin]

    def get_queryset(self):
        qs = Arret.objects.select_related('ligne').all()
        ligne_id = self.request.query_params.get('ligne')
        if ligne_id:
            qs = qs.filter(ligne_id=ligne_id)
        return qs


class RetrieveUpdateDestroyGestionArretView(RetrieveUpdateDestroyAPIView):
    serializer_class = GestionArretSerializer
    permission_classes = [IsAuthenticated, EstSuperAdmin]
    queryset = Arret.objects.all()


class BusesProchesView(APIView):
    """Renvoie l'arrêt le plus proche de l'utilisateur + les bus qui s'y approchent."""
    permission_classes = [AllowAny]

    def get(self, request):
        from math import radians, sin, cos, sqrt, atan2
        try:
            lat = float(request.query_params.get('lat'))
            lng = float(request.query_params.get('lng'))
        except (TypeError, ValueError):
            return Response({'error': 'lat et lng requis'}, status=400)

        def haversine(lat1, lon1, lat2, lon2):
            R = 6371
            lat1, lon1, lat2, lon2 = map(radians, [lat1, lon1, lat2, lon2])
            dlat, dlon = lat2 - lat1, lon2 - lon1
            a = sin(dlat/2)**2 + cos(lat1)*cos(lat2)*sin(dlon/2)**2
            return R * 2 * atan2(sqrt(a), sqrt(1-a))

        arrets = Arret.objects.select_related('ligne').all()
        arret_proche = None
        min_dist = float('inf')
        for arret in arrets:
            d = haversine(lat, lng, arret.latitude, arret.longitude)
            if d < min_dist:
                min_dist = d
                arret_proche = arret

        if not arret_proche:
            return Response({'arret_proche': None, 'buses': []})

        tatas_proches = arret_proche.get_tatas_proches(rayon_km=3)
        buses = []
        for tata in tatas_proches:
            derniere = tata.get_derniere_position()
            if derniere:
                eta = derniere.calculer_eta(arret_proche)
                buses.append({
                    'tata_id': tata.tata_id,
                    'immatriculation': tata.immatriculation,
                    'ligne_numero': tata.ligne.numero_ligne,
                    'ligne_id': tata.ligne.id,
                    'statut_bord': derniere.statut_bord,
                    'passagers_bord': derniere.passagers_bord,
                    'capacite_max': tata.capacite_max,
                    'eta_minutes': eta,
                    'vitesse': derniere.vitesse,
                })

        buses.sort(key=lambda x: (x['eta_minutes'] is None, x['eta_minutes'] or 0))

        return Response({
            'arret_proche': {
                'id': arret_proche.id,
                'nom_arret': arret_proche.nom_arret,
                'latitude': arret_proche.latitude,
                'longitude': arret_proche.longitude,
                'ligne_numero': arret_proche.ligne.numero_ligne,
                'distance_km': round(min_dist, 3),
            },
            'buses': buses,
        })


# ─── Réinitialisation mot de passe ───────────────────────────────────────────

class DemandeReinitialisationMotDePasse(APIView):
    """Étape 1 — reçoit email ou username, envoie un lien par mail."""
    permission_classes = [AllowAny]

    def post(self, request):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.http import urlsafe_base64_encode
        from django.utils.encoding import force_bytes
        from .models import Utilisateur

        identifiant = request.data.get('identifiant', '').strip()
        if not identifiant:
            return Response({'error': 'Veuillez saisir votre adresse email.'}, status=400)

        user = Utilisateur.objects.filter(email__iexact=identifiant, is_active=True).first()

        if user and user.email:
            token = default_token_generator.make_token(user)
            uid   = urlsafe_base64_encode(force_bytes(user.pk))
            reset_url = (
                f"{request.scheme}://{request.get_host()}"
                f"/login/?action=reset&uid={uid}&token={token}"
            )
            html_body = f"""
            <div style="font-family:sans-serif;max-width:520px;margin:auto;background:#f8f9fa;padding:2rem;border-radius:12px;">
              <div style="background:#0d6efd;border-radius:10px;padding:1.5rem;text-align:center;margin-bottom:1.5rem;">
                <h2 style="color:#fff;margin:0;font-size:1.3rem;">Réinitialisation du mot de passe</h2>
                <p style="color:rgba(255,255,255,.8);margin:.4rem 0 0;font-size:.85rem;">Suivi des Tatas</p>
              </div>
              <p style="color:#212529;">Bonjour <strong>{user.get_full_name() or user.username}</strong>,</p>
              <p style="color:#495057;">Vous avez demandé la réinitialisation de votre mot de passe.
                 Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe :</p>
              <div style="text-align:center;margin:2rem 0;">
                <a href="{reset_url}"
                   style="background:#0d6efd;color:#fff;text-decoration:none;padding:.85rem 2rem;
                          border-radius:8px;font-weight:700;font-size:1rem;">
                  Réinitialiser mon mot de passe
                </a>
              </div>
              <p style="color:#6c757d;font-size:.82rem;">
                Ce lien expire dans 24 heures. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.
              </p>
              <hr style="border:none;border-top:1px solid #dee2e6;margin:1.5rem 0;">
              <p style="color:#adb5bd;font-size:.78rem;text-align:center;">Suivi des Tatas — Dakar, Sénégal</p>
            </div>
            """
            send_mail(
                subject='Réinitialisation de votre mot de passe — Suivi des Tatas',
                message=f"Réinitialisez votre mot de passe ici : {reset_url}",
                html_message=html_body,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )

        return Response({'message': "Si ce compte existe, un email de réinitialisation a été envoyé."})


class ConfirmerReinitialisationMotDePasse(APIView):
    """Étape 2 — valide le token et change le mot de passe."""
    permission_classes = [AllowAny]

    def post(self, request):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.http import urlsafe_base64_decode
        from django.utils.encoding import force_str
        from .models import Utilisateur

        uid_b64          = request.data.get('uid', '').strip()
        token            = request.data.get('token', '').strip()
        new_password     = request.data.get('new_password', '')
        confirm_password = request.data.get('confirm_password', '')

        if not all([uid_b64, token, new_password, confirm_password]):
            return Response({'error': 'Tous les champs sont requis.'}, status=400)

        if new_password != confirm_password:
            return Response({'error': 'Les mots de passe ne correspondent pas.'}, status=400)

        if len(new_password) < 8:
            return Response({'error': 'Le mot de passe doit contenir au moins 8 caractères.'}, status=400)

        try:
            uid  = force_str(urlsafe_base64_decode(uid_b64))
            user = Utilisateur.objects.get(pk=uid)
        except Exception:
            return Response({'error': 'Lien invalide.'}, status=400)

        if not default_token_generator.check_token(user, token):
            return Response({'error': 'Lien expiré ou invalide. Demandez un nouveau lien.'}, status=400)

        user.set_password(new_password)
        user.save()

        return Response({'message': 'Mot de passe réinitialisé. Vous pouvez vous connecter.'})


class ListArretsView(ListAPIView):
    serializer_class = ArretSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        qs = Arret.objects.all()
        ligne_id = self.request.query_params.get('ligne')
        if ligne_id:
            qs = qs.filter(ligne__id=ligne_id)
        return qs


class ArretEtaView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        arret = get_object_or_404(Arret, pk=pk)

        latest_ids = (
            DonneesTata.objects
            .values('tata_id')
            .annotate(latest_id=Max('id'))
            .values_list('latest_id', flat=True)
        )
        dernieres_donnees = (
            DonneesTata.objects
            .filter(id__in=latest_ids)
            .select_related('tata')
        )

        rayon_km = 5
        approchants = []
        from math import radians, sin, cos, sqrt, atan2

        for donnee in dernieres_donnees:
            lat1, lon1 = radians(donnee.latitude), radians(donnee.longitude)
            lat2, lon2 = radians(arret.latitude), radians(arret.longitude)
            dlat, dlon = lat2 - lat1, lon2 - lon1
            a = sin(dlat/2)**2 + cos(lat1) * cos(lat2) * sin(dlon/2)**2
            distance_km = round(6371 * 2 * atan2(sqrt(a), sqrt(1 - a)), 2)

            if distance_km > rayon_km:
                continue

            eta = donnee.calculer_eta(arret)  # minutes, None si vitesse == 0

            approchants.append({
                'tata_id':         donnee.tata.tata_id,
                'immatriculation': donnee.tata.immatriculation,
                'capacite_max':    donnee.tata.capacite_max,
                'statut_bord':     donnee.statut_bord,
                'taux_remplissage': donnee.calculer_taux_remplissage(),
                'distance_km':     distance_km,
                'eta_minutes':     eta,
                'vitesse':         donnee.vitesse,
                'latitude':        donnee.latitude,
                'longitude':       donnee.longitude,
                'derniere_position': donnee.created_at,
            })

        approchants.sort(key=lambda t: (t['eta_minutes'] is None, t['eta_minutes'] or 0))

        return Response({
            'arret': ArretSerializer(arret).data,
            'tatas_approchants': approchants,
        })