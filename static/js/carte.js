// static/js/carte.js

document.addEventListener('DOMContentLoaded', function () {

    // =========================================================
    // 1. INITIALISATION DE LA CARTE
    // =========================================================
    mapboxgl.accessToken = 'VOTRE_TOKEN_MAPBOX_ICI';

    var map = new mapboxgl.Map({
        container: 'map',
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [-17.4441, 14.6937],
        zoom: 13
    });

    map.addControl(new mapboxgl.NavigationControl(), 'top-right');


    // =========================================================
    // 2. ICONES COLORÉES SELON LE STATUT
    // =========================================================
    function getCouleur(statut_bord) {
        if (statut_bord === 'surcharge') return '#FF0000';
        if (statut_bord === 'plein')     return '#FF6600';
        if (statut_bord === 'moyen')     return '#FFA500';
        return '#22C55E';
    }

    function creerElementMarqueur(statut_bord) {
        var couleur = getCouleur(statut_bord);
        var el = document.createElement('div');
        if (statut_bord === 'surcharge') el.className = 'pulse';
        el.style.cssText = [
            'width:32px', 'height:32px',
            'background-color:' + couleur,
            'border-radius:8px',
            'border:2px solid rgba(255,255,255,0.9)',
            'box-shadow:0 3px 8px rgba(0,0,0,0.35)',
            'display:flex', 'align-items:center', 'justify-content:center',
            'cursor:pointer'
        ].join(';');
        el.innerHTML = '<i class="bi bi-bus-front-fill" style="color:#fff;font-size:15px;line-height:1;pointer-events:none"></i>';
        return el;
    }


    // =========================================================
    // 3. STOCKAGE DES MARQUEURS ET ÉTAT DU FILTRE
    // =========================================================
    var marqueurs = {};   // { tata_id: { marker: mapboxgl.Marker, visible: bool } }
    var tataCourants = [];
    var filtreActif = null;
    var itineraireMarqueurs = [];


    // =========================================================
    // 4. HELPERS POPUP ET VISIBILITÉ
    // =========================================================
    function construirePopup(tata, donnee) {
        var taux    = Math.round((donnee.passagers_bord / tata.capacite_max) * 100);
        var statut  = donnee.statut_bord || 'vide';
        var couleur = getCouleur(statut);
        var labels  = { vide: 'Vide', moyen: 'Moyen', plein: 'Plein', surcharge: 'Surcharge' };
        var heure   = new Date(donnee.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        return `
            <div class="popup-tata">
                <div class="popup-tata-header" style="border-left:4px solid ${couleur}">
                    <div class="popup-tata-immat">
                        <i class="bi bi-bus-front-fill" style="color:${couleur}"></i>
                        ${tata.immatriculation}
                    </div>
                    <span class="tata-badge badge-${statut}">${labels[statut] || statut}</span>
                </div>
                <div class="popup-tata-body">
                    <div class="popup-taux-label">
                        <span>Remplissage</span>
                        <strong style="color:${couleur}">${taux}%</strong>
                    </div>
                    <div class="tata-barre-wrapper">
                        <div class="tata-barre barre-${statut}" style="width:${Math.min(taux,100)}%"></div>
                    </div>
                    <div class="popup-tata-rows">
                        <div class="popup-tata-row">
                            <i class="bi bi-people-fill"></i>
                            <span>${donnee.passagers_bord} / ${tata.capacite_max} passagers</span>
                        </div>
                        <div class="popup-tata-row">
                            <i class="bi bi-speedometer2"></i>
                            <span>${donnee.vitesse} km/h</span>
                        </div>
                        <div class="popup-tata-row">
                            <i class="bi bi-clock"></i>
                            <span>Mis à jour à ${heure}</span>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function estVisible(tata) {
        if (!filtreActif) return true;
        return tata.ligne_id === filtreActif.ligne_id;
    }


    // =========================================================
    // 5. MISE À JOUR DES MARQUEURS DEPUIS L'API
    // =========================================================
    function syncMarqueur(tata) {
        var donnee = tata.derniere_donnee;
        if (!donnee || !donnee.latitude) return;

        var lat     = donnee.latitude;
        var lng     = donnee.longitude;
        var statut  = donnee.statut_bord || 'vide';
        var visible = estVisible(tata);

        if (marqueurs[tata.tata_id]) {
            var m = marqueurs[tata.tata_id];

            m.marker.setLngLat([lng, lat]);

            // Mise à jour couleur et animation de l'élément DOM
            var el = m.marker.getElement();
            el.style.backgroundColor = getCouleur(statut);
            el.className = statut === 'surcharge' ? 'pulse' : '';

            m.marker.getPopup().setHTML(construirePopup(tata, donnee));

            if (visible && !m.visible) {
                m.marker.addTo(map);
                m.visible = true;
            } else if (!visible && m.visible) {
                m.marker.remove();
                m.visible = false;
            }
        } else {
            var elNouv = creerElementMarqueur(statut);
            var popup  = new mapboxgl.Popup({ offset: 25, closeButton: true, maxWidth: '280px' })
                .setHTML(construirePopup(tata, donnee));
            var marqueur = new mapboxgl.Marker({ element: elNouv, anchor: 'center' })
                .setLngLat([lng, lat])
                .setPopup(popup);
            if (visible) marqueur.addTo(map);
            marqueurs[tata.tata_id] = { marker: marqueur, visible: visible };
        }
    }

    function mettreAJourMarqueurs() {
        fetch(window.API_TATAS_URL || '/api/tatas/')
            .then(function(response) { return response.json(); })
            .then(function(tatas) {
                tataCourants = tatas;
                tatas.forEach(syncMarqueur);
                mettreAJourPanneau(tatas);
            })
            .catch(function(erreur) {
                console.error('Erreur mise à jour carte:', erreur);
            });
    }


    // =========================================================
    // 6. PANNEAU D'INFORMATIONS LATÉRAL
    // =========================================================
    var rechercheInput = document.getElementById('recherche-tata');
    if (rechercheInput) {
        rechercheInput.addEventListener('input', appliquerRecherche);
    }

    function appliquerRecherche() {
        var q = rechercheInput ? rechercheInput.value.toLowerCase().trim() : '';
        document.querySelectorAll('#liste-tatas .tata-item').forEach(function(el) {
            if (!q) { el.hidden = false; return; }
            var immat = el.querySelector('.tata-immat');
            el.hidden = !(immat && immat.textContent.toLowerCase().includes(q));
        });
    }

    function mettreAJourPanneau(tatas) {
        var listeTatas      = document.getElementById('liste-tatas');
        var elEnLigne       = document.getElementById('compteur-en-ligne');
        var elSurcharge     = document.getElementById('compteur-surcharge');
        var elMaj           = document.getElementById('derniere-maj');
        var elCompteurListe = document.getElementById('compteur-liste');

        var avecPosition = tatas.filter(function(t) {
            return t.derniere_donnee && t.derniere_donnee.latitude;
        });
        var nbSurcharge = avecPosition.filter(function(t) {
            return t.derniere_donnee.statut_bord === 'surcharge';
        }).length;

        if (elEnLigne)   elEnLigne.textContent   = avecPosition.length;
        if (elSurcharge) elSurcharge.textContent  = nbSurcharge;
        if (elMaj)       elMaj.textContent        = new Date().toLocaleTimeString();

        if (!listeTatas) return;

        var tatasFiltres = filtreActif
            ? avecPosition.filter(function(t) { return t.ligne_id === filtreActif.ligne_id; })
            : avecPosition;

        if (elCompteurListe) elCompteurListe.textContent = tatasFiltres.length;

        if (tatasFiltres.length === 0) {
            listeTatas.innerHTML =
                '<li class="liste-vide"><i class="bi bi-bus-front me-2"></i>Aucun véhicule actif</li>';
            return;
        }

        listeTatas.innerHTML = tatasFiltres.map(function(tata) {
            var donnee    = tata.derniere_donnee;
            var taux      = Math.round((donnee.passagers_bord / tata.capacite_max) * 100);
            var statut    = donnee.statut_bord || 'vide';
            var mouvement = donnee.vitesse > 0
                ? '<span class="text-muted" style="font-size:11px">En mouvement</span>'
                : '<span class="text-muted" style="font-size:11px">À l\'arrêt</span>';
            return `
                <li class="tata-item" onclick="centrerSur('${tata.tata_id}')">
                    <div class="tata-item-header">
                        <span class="tata-immat">${tata.immatriculation}</span>
                        <span class="tata-badge badge-${statut}">${taux}%</span>
                    </div>
                    <div class="tata-barre-wrapper">
                        <div class="tata-barre barre-${statut}"
                             style="width:${Math.min(taux, 100)}%"></div>
                    </div>
                    <div class="tata-item-details mt-1">${mouvement}</div>
                </li>
            `;
        }).join('');

        appliquerRecherche();
    }


    // =========================================================
    // 7. CENTRER LA CARTE SUR UN TATA (clic depuis panneau)
    // =========================================================
    window.centrerSur = function(tata_id) {
        var m = marqueurs[tata_id];
        if (m) {
            var lngLat = m.marker.getLngLat();
            map.flyTo({ center: [lngLat.lng, lngLat.lat], zoom: 16, duration: 800 });
            if (!m.marker.getPopup().isOpen()) m.marker.togglePopup();
        }
    };


    // =========================================================
    // TRACÉ DE L'ITINÉRAIRE SUR LA CARTE
    // =========================================================
    function coordValide(lng, lat) {
        return lng != null && lat != null && (lng !== 0 || lat !== 0);
    }

    function creerPinArret(couleur) {
        var el = document.createElement('div');
        el.style.cssText = [
            'width:14px', 'height:14px',
            'background:' + couleur,
            'border:2.5px solid #fff',
            'border-radius:50%',
            'box-shadow:0 2px 6px rgba(0,0,0,.35)'
        ].join(';');
        return el;
    }

    // Appelle Mapbox Directions API et retourne la géométrie routière réelle.
    // Fallback sur les lignes droites si l'API échoue.
    function fetchRouteGeometry(coords) {
        if (coords.length < 2) return Promise.resolve(coords);
        var waypoints = coords.slice(0, 25)
            .map(function(c) { return c[0] + ',' + c[1]; }).join(';');
        var url = 'https://api.mapbox.com/directions/v5/mapbox/driving/' + waypoints +
                  '?geometries=geojson&overview=full&access_token=' + mapboxgl.accessToken;
        return fetch(url)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data.routes && data.routes[0] && data.routes[0].geometry) {
                    return data.routes[0].geometry.coordinates;
                }
                return coords;
            })
            .catch(function() { return coords; });
    }

    function _dessinerItineraire(busRouteCoords, walkCoords) {
        if (busRouteCoords.length === 0) return;
        try {
            map.addSource('itin-bus', {
                type: 'geojson',
                data: { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: busRouteCoords } }
            });
            map.addLayer({
                id: 'itin-bus-bg', type: 'line', source: 'itin-bus',
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: { 'line-color': '#fff', 'line-width': 8, 'line-opacity': 0.85 }
            });
            map.addLayer({
                id: 'itin-bus-line', type: 'line', source: 'itin-bus',
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: { 'line-color': '#1558d6', 'line-width': 5 }
            });

            if (walkCoords.length > 0) {
                map.addSource('itin-walk', {
                    type: 'geojson',
                    data: { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: walkCoords } }
                });
                map.addLayer({
                    id: 'itin-walk-line', type: 'line', source: 'itin-walk',
                    layout: { 'line-join': 'round', 'line-cap': 'round' },
                    paint: { 'line-color': '#64748b', 'line-width': 3, 'line-dasharray': [3, 4] }
                });
            }

            var firstCoord = busRouteCoords[0][0];
            var lastLine   = busRouteCoords[busRouteCoords.length - 1];
            var lastCoord  = lastLine[lastLine.length - 1];
            itineraireMarqueurs.push(
                new mapboxgl.Marker({ element: creerPinArret('#22c55e'), anchor: 'center' })
                    .setLngLat(firstCoord).addTo(map)
            );
            itineraireMarqueurs.push(
                new mapboxgl.Marker({ element: creerPinArret('#ef4444'), anchor: 'center' })
                    .setLngLat(lastCoord).addTo(map)
            );

            var allCoords = busRouteCoords.concat(walkCoords).reduce(function(acc, line) {
                return acc.concat(line);
            }, []);
            var bounds = allCoords.reduce(function(b, c) {
                return b.extend(c);
            }, new mapboxgl.LngLatBounds(allCoords[0], allCoords[0]));
            map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 1000 });

        } catch (e) {
            console.error('Erreur tracé itinéraire:', e);
        }
    }

    function tracerItineraire(segments) {
        effacerItineraire();
        if (!segments || segments.length === 0) return;

        // Coordonnées brutes par segment (arrêts en DB)
        var segmentsCoords = segments.map(function(seg) {
            var coords = [];
            if (coordValide(seg.arret_depart.longitude, seg.arret_depart.latitude))
                coords.push([seg.arret_depart.longitude, seg.arret_depart.latitude]);
            seg.arrets_intermediaires.forEach(function(a) {
                if (coordValide(a.lng, a.lat)) coords.push([a.lng, a.lat]);
            });
            if (coordValide(seg.arret_arrivee.longitude, seg.arret_arrivee.latitude))
                coords.push([seg.arret_arrivee.longitude, seg.arret_arrivee.latitude]);
            return coords;
        }).filter(function(c) { return c.length >= 2; });

        if (segmentsCoords.length === 0) return;

        // Sections à pied entre segments (lignes droites, courte distance)
        var walkCoords = [];
        for (var i = 0; i < segments.length - 1; i++) {
            var s1 = segments[i].arret_arrivee;
            var s2 = segments[i + 1].arret_depart;
            if (coordValide(s1.longitude, s1.latitude) && coordValide(s2.longitude, s2.latitude))
                walkCoords.push([[s1.longitude, s1.latitude], [s2.longitude, s2.latitude]]);
        }

        // Récupérer la géométrie routière réelle pour chaque segment bus
        Promise.all(segmentsCoords.map(fetchRouteGeometry))
            .then(function(routeCoords) {
                var busRouteCoords = routeCoords.filter(function(c) { return c && c.length >= 2; });
                _dessinerItineraire(busRouteCoords, walkCoords);
            });
    }

    function effacerItineraire() {
        ['itin-bus-line', 'itin-bus-bg', 'itin-walk-line'].forEach(function(id) {
            if (map.getLayer(id)) map.removeLayer(id);
        });
        ['itin-bus', 'itin-walk'].forEach(function(id) {
            if (map.getSource(id)) map.removeSource(id);
        });
        itineraireMarqueurs.forEach(function(m) { m.remove(); });
        itineraireMarqueurs = [];
    }


    // =========================================================
    // 8. RÉACTION AUX ÉVÉNEMENTS DU TEMPLATE
    // =========================================================
    function appliquerFiltre() {
        tataCourants.forEach(function(tata) {
            var m = marqueurs[tata.tata_id];
            if (!m) return;
            var shouldBeVisible = estVisible(tata);
            if (shouldBeVisible && !m.visible) {
                m.marker.addTo(map);
                m.visible = true;
            } else if (!shouldBeVisible && m.visible) {
                m.marker.remove();
                m.visible = false;
            }
        });
        mettreAJourPanneau(tataCourants);
    }

    document.addEventListener('ligne:selectionnee', function(e) {
        filtreActif = { ligne_id: parseInt(e.detail.id, 10) };
        appliquerFiltre();
    });

    document.addEventListener('ligne:reset', function() {
        filtreActif = null;
        appliquerFiltre();
    });

    document.addEventListener('itineraire:trouve', function(e) {
        filtreActif = { ligne_id: parseInt(e.detail.ligne_id, 10) };
        appliquerFiltre();
        if (e.detail.segments) tracerItineraire(e.detail.segments);
    });

    document.addEventListener('itineraire:reset', function() {
        filtreActif = null;
        appliquerFiltre();
        effacerItineraire();
    });


    // =========================================================
    // 9. DÉMARRAGE
    // =========================================================
    if (window.TATAS_INITIAUX && window.TATAS_INITIAUX.length > 0) {
        tataCourants = window.TATAS_INITIAUX;
        window.TATAS_INITIAUX.forEach(syncMarqueur);
        mettreAJourPanneau(window.TATAS_INITIAUX);
    }

    mettreAJourMarqueurs();
    setInterval(mettreAJourMarqueurs, 10000);

}); // fin DOMContentLoaded
