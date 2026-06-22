from rest_framework.permissions import BasePermission
from django.conf import settings


class CleAPIPermission(BasePermission):
    """Vérifie le header X-API-KEY pour les requêtes ESP32."""
    def has_permission(self, request, view):
        cle = request.META.get('HTTP_X_API_KEY', '')
        return cle == settings.API_KEY


class EstSuperAdmin(BasePermission):
    """Autorise les super_admin ET les superuser Django (createsuperuser sans role)."""
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (request.user.role == 'super_admin' or request.user.is_superuser)
        )


class EstAdminGIE(BasePermission):
    """Autorise uniquement les utilisateurs avec le rôle admin_gie."""
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == 'admin_gie'
        )


class EstProprietaire(BasePermission):
    """Autorise uniquement les utilisateurs avec le rôle proprietaire."""
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == 'proprietaire'
        )