from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import Tata, GIE, Alerte, DonneesTata, Ligne, Arret, AdminGIE, Proprietaire, Utilisateur

class TataAdmin(admin.ModelAdmin):
    list_display = ('tata_id', 'immatriculation', 'capacite_max', 'statut_tata', 'ligne', 'gie', 'proprietaire')
    list_filter = ('statut_tata',)
    search_fields = ('tata_id', 'immatriculation', 'created_at')

class DonneesTataAdmin(admin.ModelAdmin):
    list_display = ('tata', 'latitude', 'longitude', 'passagers_bord', 'statut_bord', 'statut_envoi', 'created_at')
    list_filter = ('tata', 'statut_bord')
    date_hierarchy = 'created_at'

class AlerteAdmin(admin.ModelAdmin):
    list_display = ('type_alerte', 'statut_alerte', 'tata', 'position', 'created_at')
    list_filter = ('type_alerte', 'statut_alerte', 'created_at')

class LigneAdmin(admin.ModelAdmin):
    list_display = ('id', 'numero_ligne', 'point_depart', 'point_arrivee', 'created_at')
    list_filter = ('id', 'numero_ligne')
    search_fields = ('numero_ligne', 'point_depart', 'point_arrivee')

class ArretAdmin(admin.ModelAdmin):
    list_display = ('id', 'nom_arret', 'ligne', 'created_at')
    list_filter = ('id', 'ligne')
    search_fields = ('nom_arret',)

class GIEAdmin(admin.ModelAdmin):
    list_display = ('id', 'nom_gie', 'admin', 'created_at')
    list_filter = ('nom_gie',)
    search_fields = ('nom_gie',)

class AdminGIEAdmin(UserAdmin):
    list_display = ('id', 'username', 'email', 'role', 'created_at')
    search_fields = ('username', 'email')
    fieldsets = UserAdmin.fieldsets + (
        ('Rôle', {'fields': ('role',)}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ('Rôle', {'fields': ('role',)}),
    )

class ProprietaireAdmin(UserAdmin):
    list_display = ('id', 'username', 'email', 'role', 'telephone', 'adresse', 'gie', 'created_at')
    list_filter = ('gie',)
    search_fields = ('username', 'email', 'telephone')
    fieldsets = UserAdmin.fieldsets + (
        ('Infos propriétaire', {'fields': ('role', 'telephone', 'adresse', 'gie')}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ('Infos propriétaire', {'fields': ('role', 'telephone', 'adresse', 'gie')}),
    )

admin.site.register(Tata, TataAdmin)
admin.site.register(DonneesTata, DonneesTataAdmin)
admin.site.register(Alerte, AlerteAdmin)
admin.site.register(Ligne, LigneAdmin)
admin.site.register(Arret, ArretAdmin)
admin.site.register(GIE, GIEAdmin)
admin.site.register(AdminGIE, AdminGIEAdmin)
admin.site.register(Proprietaire, ProprietaireAdmin)