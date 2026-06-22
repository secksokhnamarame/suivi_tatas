from datetime import timedelta
from math import radians, sin, cos, sqrt, atan2

from django.db import models
from django.utils import timezone
from django.contrib.auth.models import AbstractUser


# =============================================================
# UTILISATEURS — héritage multi-table
# AbstractUser fournit : username, email, password, is_active...
# AUTH_USER_MODEL = 'tatas.Utilisateur' obligatoire dans settings.py
# =============================================================

class Utilisateur(AbstractUser):
    ROLE_CHOICES = [
        ('super_admin',   'Super Admin'),
        ('admin_gie',     'Admin GIE'),
        ('proprietaire',  'Propriétaire de Tata'),
    ]
    role       = models.CharField(choices=ROLE_CHOICES, max_length=20)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        abstract = False

    def __str__(self):
        return f"{self.username} ({self.role})"

    def is_super_admin(self):
        return self.role == 'super_admin'

    def is_admin_gie(self):
        return self.role == 'admin_gie'

    def is_proprietaire(self):
        return self.role == 'proprietaire'


class AdminGIE(Utilisateur):
    """
    Hérite de Utilisateur — Django crée tatas_admingie
    avec un seul champ utilisateur_ptr_id (OneToOne implicite).
    Pas de champs supplémentaires : la relation GIE est portée
    par GIE.admin (OneToOne → related_name='gie_admin').
    """
    class Meta:
        verbose_name = "Admin GIE"

    def __str__(self):
        return f"{self.username}"

    def get_gie(self):
        # Retourne le GIE géré par cet admin
        return self.gie_admin

    def get_statistiques(self):
        return self.get_gie().get_statistiques()


class Proprietaire(Utilisateur):
    """
    Hérite de Utilisateur — Django crée tatas_proprietaire
    avec les champs supplémentaires + utilisateur_ptr_id.
    """
    telephone = models.CharField(max_length=20, blank=True, null=True)
    adresse   = models.TextField()
    gie       = models.ForeignKey(
        to='GIE',
        on_delete=models.CASCADE,
        related_name='proprio_gie',
        db_index=True
    )

    class Meta:
        verbose_name = "Propriétaire"

    def __str__(self):
        return f"{self.username}"

    def get_mes_tatas(self):
        return self.tata_proprio.all()

    def get_mes_alertes(self):
        return Alerte.objects.filter(
            tata__gie=self.gie,
            statut_alerte__in=['nouvelle', 'en_cours']
        )

    def tatas_en_surcharge(self):
        return Alerte.objects.filter(
            tata__gie=self.gie,
            type_alerte='surcharge',
            statut_alerte='nouvelle'
        )


# =============================================================
# GIE — groupement d'intérêt économique
# =============================================================

class GIE(models.Model):
    nom_gie    = models.CharField(max_length=50)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    admin      = models.OneToOneField(
        to=AdminGIE,
        on_delete=models.CASCADE,
        related_name='gie_admin',
        db_index=True
    )

    class Meta:
        verbose_name = "GIE"
        ordering     = ['-created_at']

    def __str__(self):
        return f"{self.nom_gie}"

    def get_flotte(self):
        return self.tata_gie.all()

    def get_tatas_actifs(self):
        return self.tata_gie.filter(statut_tata='actif')

    def get_alertes_actives(self):
        return Alerte.objects.filter(
            tata__gie=self,
            statut_alerte__in=['nouvelle', 'en_cours']
        )

    def get_proprietaires(self):
        return self.proprio_gie.all()

    def get_statistiques(self):
        return {
            'total_tatas':       self.tata_gie.count(),
            'tatas_actifs':      self.get_tatas_actifs().count(),
            'alertes_actives':   self.get_alertes_actives().count(),
            'proprietaires':     self.get_proprietaires().count(),
        }


# =============================================================
# LIGNE + ARRET
# =============================================================

class Ligne(models.Model):
    numero_ligne  = models.IntegerField()
    point_depart  = models.CharField(max_length=50)
    point_arrivee = models.CharField(max_length=50)
    created_at    = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "Ligne"
        ordering     = ['-created_at']

    def __str__(self):
        return f"Ligne {self.numero_ligne}"

    def get_arrets(self):
        return self.ligne_arret.all()

    def nombre_arrets(self):
        return self.ligne_arret.count()

    def get_tatas_actifs(self):
        return self.tata_ligne.filter(statut_tata='actif')

    def calcule_distance_totale(self):
        """Distance totale de la ligne en km via formule Haversine."""
        arrets = list(self.get_arrets())
        if len(arrets) < 2:
            return 0
        total = 0
        R = 6371
        for i in range(len(arrets) - 1):
            lat1 = radians(arrets[i].latitude)
            lon1 = radians(arrets[i].longitude)
            lat2 = radians(arrets[i + 1].latitude)
            lon2 = radians(arrets[i + 1].longitude)
            dlat, dlon = lat2 - lat1, lon2 - lon1
            a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
            total += R * 2 * atan2(sqrt(a), sqrt(1 - a))
        return round(total, 2)


class Arret(models.Model):
    nom_arret  = models.CharField(max_length=50)
    latitude   = models.FloatField()
    longitude  = models.FloatField()
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    ligne      = models.ForeignKey(
        to=Ligne,
        on_delete=models.CASCADE,
        related_name='ligne_arret',
        db_index=True
    )

    class Meta:
        verbose_name = "Arrêt"
        ordering     = ['-created_at']

    def __str__(self):
        return f"{self.nom_arret}"

    def get_tatas_proches(self, rayon_km=0.5):
        """Retourne les tatas dont la dernière position est dans le rayon donné."""
        tatas_proches = []
        # distinct('tata') nécessite PostgreSQL — avec MySQL on filtre manuellement
        vus = set()
        dernieres = DonneesTata.objects.select_related('tata').order_by(
            'tata', '-created_at'
        )
        for donnee in dernieres:
            if donnee.tata_id in vus:
                continue
            vus.add(donnee.tata_id)
            lat1 = radians(self.latitude)
            lon1 = radians(self.longitude)
            lat2 = radians(donnee.latitude)
            lon2 = radians(donnee.longitude)
            dlat, dlon = lat2 - lat1, lon2 - lon1
            a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
            distance = 6371 * 2 * atan2(sqrt(a), sqrt(1 - a))
            if distance <= rayon_km:
                tatas_proches.append(donnee.tata)
        return tatas_proches

    def get_prochain_tata(self):
        tatas = self.get_tatas_proches(rayon_km=2)
        return tatas[0] if tatas else None


# =============================================================
# TATA
# =============================================================

class Tata(models.Model):
    STATUT_CHOICES = [
        ('actif',   'En circulation'),
        ('inactif', 'À l\'arrêt'),
    ]

    tata_id        = models.CharField(primary_key=True, max_length=50)
    immatriculation = models.CharField(max_length=20, unique=True)
    capacite_max   = models.IntegerField(default=50)
    statut_tata    = models.CharField(choices=STATUT_CHOICES, default='actif', max_length=10)
    created_at     = models.DateTimeField(auto_now_add=True, db_index=True)

    ligne = models.ForeignKey(
        to=Ligne,
        on_delete=models.CASCADE,
        related_name='tata_ligne',
        db_index=True
    )
    gie = models.ForeignKey(
        to=GIE,
        on_delete=models.CASCADE,
        related_name='tata_gie',
        db_index=True
    )
    proprietaire = models.ForeignKey(
        to=Proprietaire,
        on_delete=models.CASCADE,
        related_name='tata_proprio',
        db_index=True
    )

    class Meta:
        verbose_name = "Tata"
        ordering     = ['tata_id']

    def __str__(self):
        return f"{self.tata_id} — {self.immatriculation}"

    def get_derniere_position(self):
        # Meta.ordering = ['-created_at'] sur DonneesTata garantit la plus récente
        return self.donnees.first()

    def get_statut_actuel(self):
        derniere = self.get_derniere_position()
        return derniere.statut_bord if derniere else 'inconnu'

    def est_hors_ligne(self):
        """True si aucune donnée reçue depuis plus de 5 minutes."""
        derniere = self.get_derniere_position()
        if not derniere:
            return True
        return timezone.now() - derniere.created_at > timedelta(minutes=5)

    def calcule_vitesse_moyenne(self, nb_derniers=10):
        donnees = list(self.donnees.all()[:nb_derniers])
        if not donnees:
            return 0
        return round(sum(d.vitesse for d in donnees) / len(donnees), 1)


# =============================================================
# DONNÉES TATA — une ligne = une transmission de l'ESP32
# =============================================================

class DonneesTata(models.Model):
    STATUT_BORD = [
        ('vide',      'Vide'),
        ('moyen',     'Moyen'),
        ('plein',     'Plein'),
        ('surcharge', 'Surcharge'),
    ]
    STATUT_ENVOI = [
        ('temps_reel', 'Temps réel'),
        ('differer',   'En différé'),
    ]

    latitude       = models.FloatField()
    longitude      = models.FloatField()
    vitesse        = models.FloatField(default=0)
    passagers_bord = models.IntegerField(default=0)
    statut_bord    = models.CharField(choices=STATUT_BORD, default='vide', max_length=10)
    statut_envoi   = models.CharField(choices=STATUT_ENVOI, default='temps_reel', max_length=10)
    created_at     = models.DateTimeField(auto_now_add=True, db_index=True)

    tata = models.ForeignKey(
        to=Tata,
        on_delete=models.CASCADE,
        related_name='donnees',     # obj.donnees.first() dans TataCarteSerializer
        db_index=True
    )

    class Meta:
        verbose_name = "Données Tata"
        ordering     = ['-created_at']   # .first() = toujours la plus récente

    def __str__(self):
        return f"{self.tata.immatriculation} — {self.created_at:%Y-%m-%d %H:%M}"

    def calculer_taux_remplissage(self):
        if self.tata.capacite_max == 0:
            return 0
        return (self.passagers_bord / self.tata.capacite_max) * 100

    def get_statut_remplissage(self):
        """
        Seuils cohérents avec la légende HTML de carte.html :
        < 50%  → vide
        < 80%  → moyen
        ≤ 100% → plein
        > 100% → surcharge
        """
        taux = self.calculer_taux_remplissage()
        if taux < 50:
            return 'vide'
        elif taux < 80:
            return 'moyen'
        elif taux <= 100:
            return 'plein'
        else:
            return 'surcharge'

    def est_en_surcharge(self):
        return self.get_statut_remplissage() == 'surcharge'

    def est_en_differer(self):
        return self.statut_envoi == 'differer'

    def est_en_temps_reel(self):
        return self.statut_envoi == 'temps_reel'

    def calculer_eta(self, arret):
        """
        Estimation du temps d'arrivée à un arrêt en minutes.
        Retourne None si le tata est à l'arrêt (vitesse = 0).
        """
        if self.vitesse == 0:
            return None
        R = 6371
        lat1 = radians(self.latitude)
        lon1 = radians(self.longitude)
        lat2 = radians(arret.latitude)
        lon2 = radians(arret.longitude)
        dlat = lat2 - lat1
        dlon = lon2 - lon1
        a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
        distance_km = R * 2 * atan2(sqrt(a), sqrt(1 - a))
        return round((distance_km / self.vitesse) * 60, 1)


# =============================================================
# ALERTE — créée automatiquement par RecevoirDonneesView
# =============================================================

class Alerte(models.Model):
    TYPE_ALERTE = [
        ('surcharge',  'Surcharge'),
        ('hors_ligne', 'Hors Service'),
        ('reseau',     'Problème Réseau'),
        ('capteur',    'Problème Capteur'),
    ]
    STATUT_ALERTE = [
        ('nouvelle',  'Nouvelle'),
        ('en_cours',  'En cours'),
        ('traitee',   'Traitée'),
    ]

    type_alerte     = models.CharField(choices=TYPE_ALERTE, max_length=10)
    statut_alerte   = models.CharField(choices=STATUT_ALERTE, max_length=10, default='nouvelle')
    created_at      = models.DateTimeField(auto_now_add=True, db_index=True)
    traitement_note = models.TextField(blank=True, null=True)
    date_traitement = models.DateTimeField(null=True, blank=True)

    position = models.ForeignKey(
        to=DonneesTata,
        on_delete=models.CASCADE,
        related_name='position_alertes',
        db_index=True
    )
    tata = models.ForeignKey(
        to=Tata,
        on_delete=models.CASCADE,
        related_name='tata_alerte',
        db_index=True
    )
    traite_par = models.ForeignKey(
        to=Utilisateur,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='alertes_traitees'
    )

    class Meta:
        verbose_name = "Alerte"
        ordering     = ['-created_at']

    def __str__(self):
        return f"{self.type_alerte} — {self.tata.immatriculation}"

    def marquer_en_cours(self, utilisateur):
        self.statut_alerte = 'en_cours'
        self.traite_par    = utilisateur
        self.save()

    def marquer_traitee(self, utilisateur, note=''):
        self.statut_alerte   = 'traitee'
        self.traite_par      = utilisateur
        self.traitement_note = note
        self.date_traitement = timezone.now()
        self.save()

    def est_nouvelle(self):
        return self.statut_alerte == 'nouvelle'

    def get_description(self):
        descriptions = {
            'surcharge':  f"Surcharge détectée sur {self.tata.immatriculation}",
            'hors_ligne': f"Tata {self.tata.immatriculation} hors ligne",
            'reseau':     f"Problème réseau sur {self.tata.immatriculation}",
            'capteur':    f"Problème capteur sur {self.tata.immatriculation}",
        }
        return descriptions.get(self.type_alerte, 'Alerte inconnue')