import json
from django.shortcuts import render
from django.core.serializers.json import DjangoJSONEncoder
from .models import Tata, Ligne, Arret
from .serializers import TataCarteSerializer


def login_view(request):
    return render(request, 'tatas/login.html')


def dashboard(request):
    return render(request, 'tatas/dashboard.html')


def super_admin_dashboard(request):
    return render(request, 'tatas/super_admin_dashboard.html')


def admin_gie_dashboard(request):
    return render(request, 'tatas/admin_gie_dashboard.html')


def proprietaire_dashboard(request):
    return render(request, 'tatas/proprietaire_dashboard.html')


def home(request):
    nb_tatas  = Tata.objects.filter(statut_tata='actif').count()
    nb_lignes = Ligne.objects.count()
    nb_arrets = Arret.objects.count()
    return render(request, 'tatas/home.html', {
        'nb_tatas':  nb_tatas,
        'nb_lignes': nb_lignes,
        'nb_arrets': nb_arrets,
    })


def carte(request):
    tatas = Tata.objects.filter(statut_tata='actif').prefetch_related('donnees')
    serializer = TataCarteSerializer(tatas, many=True)
    return render(request, 'tatas/carte.html', {
        'tatas_initiaux_json': json.dumps(serializer.data, cls=DjangoJSONEncoder),
    })
