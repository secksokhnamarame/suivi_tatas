from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView
from .api_views import *
from .views import home, carte, login_view, dashboard, super_admin_dashboard, admin_gie_dashboard, proprietaire_dashboard

urlpatterns = [
    path('', home, name='home'),
    path('carte/', carte, name='carte'),
    path('login/', login_view, name='login'),
    path('dashboard/', dashboard, name='dashboard'),
    path('super-admin/', super_admin_dashboard, name='super_admin'),
    path('admin-gie/', admin_gie_dashboard, name='admin_gie'),
    path('proprietaire/', proprietaire_dashboard, name='proprietaire'),

    path('api/token/', CustomTokenObtainPairView.as_view(), name='token_obtain'),
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),

    path('api/data/', RecevoirDonneesView.as_view(), name='recevoir_donnees'),
    path('api/tatas/', ListTatasView.as_view(), name='liste_tatas'),
    path('api/tatas/<str:tata_id>/', DetailTataView.as_view(), name='detail_tata'),
    path('api/alertes/', ListAlerteView.as_view(), name='liste_alertes'),
    path('api/alertes/<int:pk>/traiter/', TraiterAlerteView.as_view(), name='traiter_alerte'),
    path('api/alertes/<int:pk>/prendre-en-charge/', PrendreEnChargeView.as_view(), name='prendre_en_charge'),

    path('api/stats/', StatistiqueView.as_view(), name='statistiques'),
    path('api/historique/', HistoriqueView.as_view(), name='historique'),
    path('api/export/', ExportCSV.as_view(), name='export_csv'),

    path('api/admin-gie/', ListCreateAdminGIEView.as_view(), name='liste_admin_gie'),
    path('api/admin-gie/<int:pk>/', RetrieveUpdateDestroyAdminGIEView.as_view(), name='detail_admin_gie'),
    path('api/gies/', ListCreateGIEView.as_view(), name='liste_gies'),
    path('api/gies/<int:pk>/', RetrieveUpdateDestroyGIEView.as_view(), name='detail_gie'),

    path('api/gestion-tatas/', ListCreateGestionTataView.as_view(), name='gestion_tatas'),
    path('api/gestion-tatas/<str:tata_id>/', RetrieveUpdateDestroyGestionTataView.as_view(), name='gestion_detail_tata'),

    path('api/mes-tatas/', MesTatasView.as_view(), name='mes_tatas'),
    path('api/proprietaires/', ListCreateProprietaireView.as_view(), name='gestion_proprietaires'),
    path('api/proprietaires/<int:pk>/', RetrieveUpdateDestroyProprietaireView.as_view(), name='gestion_detail_proprietaire'),

    path('api/me/', UtilisateurConnecteView.as_view(), name='me'),
    path('api/itineraire/', ItineraireView.as_view(), name='itineraire'),
    path('api/lignes/', ListLignesView.as_view(), name='liste_lignes'),
    path('api/gestion-lignes/', ListCreateGestionLigneView.as_view(), name='gestion_lignes'),
    path('api/gestion-lignes/<int:pk>/', RetrieveUpdateDestroyGestionLigneView.as_view(), name='gestion_detail_ligne'),
    path('api/gestion-arrets/', ListCreateGestionArretView.as_view(), name='gestion_arrets'),
    path('api/gestion-arrets/<int:pk>/', RetrieveUpdateDestroyGestionArretView.as_view(), name='gestion_detail_arret'),
    path('api/password-reset/', DemandeReinitialisationMotDePasse.as_view(), name='password_reset'),
    path('api/password-reset/confirm/', ConfirmerReinitialisationMotDePasse.as_view(), name='password_reset_confirm'),
    path('api/buses-proches/', BusesProchesView.as_view(), name='buses_proches'),
    path('api/arrets/', ListArretsView.as_view(), name='liste_arrets'),
    path('api/arrets/<int:pk>/eta/', ArretEtaView.as_view(), name='arret_eta'),
]
