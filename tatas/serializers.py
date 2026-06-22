from rest_framework import serializers
from .models import Tata, DonneesTata, Alerte, Arret, Ligne, Proprietaire, GIE, AdminGIE


class ArretSerializer(serializers.ModelSerializer):
    class Meta:
        model = Arret
        fields = ['id', 'nom_arret', 'latitude', 'longitude', 'ligne_id', 'created_at']


class LigneSerializer(serializers.ModelSerializer):
    arrets = ArretSerializer(source='ligne_arret', many=True, read_only=True)

    class Meta:
        model = Ligne
        fields = ['id', 'numero_ligne', 'point_depart', 'point_arrivee', 'created_at', 'arrets']


class TataSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tata
        fields = ['tata_id', 'immatriculation', 'capacite_max', 'statut_tata', 'created_at']


class DonneesTataSerializer(serializers.ModelSerializer):
    tata_id = serializers.CharField(write_only=True)

    class Meta:
        model = DonneesTata
        fields = [
            'tata_id',
            'latitude', 'longitude', 'vitesse',
            'passagers_bord', 'statut_bord', 'statut_envoi',
            'created_at'
        ]
        read_only_fields = ['created_at']

    def validate_latitude(self, value):
        if not (-90 <= value <= 90):
            raise serializers.ValidationError("Latitude invalide — doit être entre -90 et 90.")
        return value

    def validate_longitude(self, value):
        if not (-180 <= value <= 180):
            raise serializers.ValidationError("Longitude invalide — doit être entre -180 et 180.")
        return value

    def validate_passagers_bord(self, value):
        if value < 0:
            raise serializers.ValidationError("Le nombre de passagers ne peut pas être négatif.")
        return value

    def create(self, validated_data):
        validated_data.pop('tata_id', None)
        return super().create(validated_data)


class AlerteSerializer(serializers.ModelSerializer):
    tata_id = serializers.CharField(source='tata.tata_id', read_only=True)
    description = serializers.SerializerMethodField()
    traite_par_username = serializers.CharField(
        source='traite_par.username',
        read_only=True,
        allow_null=True
    )

    class Meta:
        model = Alerte
        fields = [
            'id', 'tata_id', 'type_alerte',
            'statut_alerte', 'created_at',
            'traitement_note', 'date_traitement',
            'traite_par_username', 'description'
        ]
        read_only_fields = ['tata_id', 'created_at', 'date_traitement',
                            'description', 'traite_par_username']

    def get_description(self, obj):
        return obj.get_description()

class DonneesTataResumSerializer(serializers.ModelSerializer):
    class Meta:
        model = DonneesTata
        fields = [
            'latitude', 'longitude', 'vitesse',
            'passagers_bord', 'statut_bord',
            'statut_envoi', 'created_at'
        ]


class TataCarteSerializer(serializers.ModelSerializer):
    derniere_donnee = serializers.SerializerMethodField()
    gie_id = serializers.IntegerField(source='gie.id', read_only=True, allow_null=True)

    class Meta:
        model = Tata
        fields = [
            'tata_id', 'immatriculation', 'capacite_max',
            'statut_tata', 'ligne_id', 'gie_id',
            'derniere_donnee'
        ]

    def get_derniere_donnee(self, obj):
        donnee = obj.donnees.first()
        if donnee:
            return DonneesTataResumSerializer(donnee).data
        return None

class GIESerializer(serializers.ModelSerializer):
    nb_tatas_actifs = serializers.SerializerMethodField()

    class Meta:
        model = GIE
        fields = ['id', 'nom_gie', 'created_at', 'nb_tatas_actifs']

    def get_nb_tatas_actifs(self, obj):
        return obj.tata_gie.filter(statut_tata='actif').count()


# ─── Serializers de gestion (CRUD admin) ─────────────────────────────────────

class AdminGIESerializer(serializers.ModelSerializer):
    """Création/modification d'un compte AdminGIE. Le rôle est forcé à 'admin_gie'."""
    password = serializers.CharField(write_only=True, required=False)

    class Meta:
        model = AdminGIE
        fields = ['id', 'username', 'email', 'password', 'first_name', 'last_name', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate(self, data):
        # Mot de passe obligatoire à la création, facultatif en mise à jour
        if not self.instance and not data.get('password'):
            raise serializers.ValidationError({'password': 'Le mot de passe est obligatoire à la création.'})
        return data

    def create(self, validated_data):
        password = validated_data.pop('password')
        admin = AdminGIE(**validated_data)
        admin.set_password(password)
        admin.role = 'admin_gie'
        admin.save()
        return admin

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class GIEGestionSerializer(serializers.ModelSerializer):
    """CRUD GIE. Le champ admin accepte la PK d'un AdminGIE existant."""
    nb_tatas_actifs = serializers.SerializerMethodField()

    class Meta:
        model = GIE
        fields = ['id', 'nom_gie', 'admin', 'nb_tatas_actifs', 'created_at']
        read_only_fields = ['id', 'nb_tatas_actifs', 'created_at']

    def get_nb_tatas_actifs(self, obj):
        return obj.tata_gie.filter(statut_tata='actif').count()

    def validate_admin(self, value):
        # Refuse si cet AdminGIE est déjà rattaché à un autre GIE (contrainte OneToOne)
        qs = GIE.objects.filter(admin=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "Cet AdminGIE est déjà rattaché à un autre GIE."
            )
        return value


class GestionArretSerializer(serializers.ModelSerializer):
    class Meta:
        model = Arret
        fields = ['id', 'nom_arret', 'latitude', 'longitude', 'ligne', 'created_at']
        read_only_fields = ['id', 'created_at']


class ProprietaireGestionSerializer(serializers.ModelSerializer):
    """Création/modification d'un compte Propriétaire. Le GIE est forcé par la vue."""
    password = serializers.CharField(write_only=True, required=False)

    class Meta:
        model = Proprietaire
        fields = ['id', 'username', 'email', 'password', 'first_name', 'last_name',
                  'telephone', 'adresse', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate(self, data):
        if not self.instance and not data.get('password'):
            raise serializers.ValidationError({'password': 'Le mot de passe est obligatoire à la création.'})
        return data

    def create(self, validated_data):
        password = validated_data.pop('password')
        proprio = Proprietaire(**validated_data)
        proprio.set_password(password)
        proprio.role = 'proprietaire'
        proprio.save()
        return proprio

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class GestionTataSerializer(serializers.ModelSerializer):
    """CRUD tata (gestion flotte). Le GIE est forcé par la vue, non fourni par le client."""

    class Meta:
        model = Tata
        fields = [
            'tata_id', 'immatriculation', 'capacite_max',
            'statut_tata', 'ligne', 'proprietaire', 'created_at',
        ]
        read_only_fields = ['created_at']

    def validate_proprietaire(self, value):
        # Le propriétaire doit appartenir au même GIE que l'admin connecté
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            try:
                gie = request.user.admingie.gie_admin
            except Exception:
                raise serializers.ValidationError(
                    "Impossible de vérifier le GIE de l'admin connecté."
                )
            if value.gie != gie:
                raise serializers.ValidationError(
                    f"Ce propriétaire n'appartient pas à votre GIE ({gie.nom_gie})."
                )
        return value