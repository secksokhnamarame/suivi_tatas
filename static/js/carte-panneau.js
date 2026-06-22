/* ══════════════════════════════════════════
   Navigation par onglets + Bottom sheet mobile
══════════════════════════════════════════ */
(function () {
  const panneauEl   = document.getElementById('panneau-actions');
  const handle      = document.getElementById('panneau-handle');
  const backdrop    = document.getElementById('mobile-backdrop');
  const mobileTitle = document.getElementById('panneau-mobile-title');
  const btnClose    = document.getElementById('btn-close-mobile-sheet');

  const TAB_LABELS = { trajet: 'Mon trajet', lignes: 'Lignes', proches: 'Près de moi' };

  function isMobile() { return window.innerWidth <= 768; }

  /* ── Active un onglet (utilisé sur desktop et mobile) ── */
  function activateTab(target) {
    document.querySelectorAll('.panneau-tab').forEach(t => t.classList.remove('panneau-tab-active'));
    var activeTab = document.querySelector('.panneau-tab[data-tab="' + target + '"]');
    if (activeTab) activeTab.classList.add('panneau-tab-active');

    document.getElementById('tab-trajet').hidden  = (target !== 'trajet');
    document.getElementById('tab-lignes').hidden  = (target !== 'lignes');
    document.getElementById('tab-proches').hidden = (target !== 'proches');

    var formZone   = document.getElementById('itin-form-zone');
    var lignesZone = document.getElementById('lignes-form-zone');
    if (formZone)   formZone.hidden   = (target !== 'trajet');
    if (lignesZone) lignesZone.hidden = (target !== 'lignes');

    if (mobileTitle && TAB_LABELS[target]) mobileTitle.textContent = TAB_LABELS[target];
  }

  /* ── Ouvre le bottom sheet (mobile) ── */
  function openMobile(tab) {
    if (tab) activateTab(tab);
    panneauEl.classList.add('panneau-mobile-open');
    if (backdrop) backdrop.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  /* ── Ferme le bottom sheet (mobile) ── */
  function closeMobile() {
    panneauEl.classList.remove('panneau-mobile-open');
    if (backdrop) backdrop.classList.remove('active');
    document.body.style.overflow = '';
    document.querySelectorAll('.mobile-tab-btn').forEach(b => b.classList.remove('active'));
  }

  /* ── Onglets dans le panneau (desktop + intérieur du sheet sur mobile) ── */
  document.querySelectorAll('.panneau-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      activateTab(this.dataset.tab);
    });
  });

  /* ── Barre d'onglets mobile (toujours visible en bas) ── */
  document.querySelectorAll('.mobile-tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = this.dataset.tab;
      document.querySelectorAll('.mobile-tab-btn').forEach(b => b.classList.remove('active'));
      this.classList.add('active');
      openMobile(target);
    });
  });

  /* ── Fermer via backdrop ou bouton fermer ── */
  if (backdrop) backdrop.addEventListener('click', closeMobile);
  if (btnClose) btnClose.addEventListener('click', closeMobile);

  /* ── Poignée : drag vers le bas pour fermer ── */
  var startY   = 0;
  var dragging = false;

  function onDragStart(e) {
    if (!isMobile()) return;
    startY   = e.touches[0].clientY;
    dragging = true;
    panneauEl.style.transition = 'none';
  }

  function onDragMove(e) {
    if (!dragging || !isMobile()) return;
    var deltaY = e.touches[0].clientY - startY;
    if (deltaY < 0) { panneauEl.style.transform = 'translateY(0)'; return; }
    panneauEl.style.transform = 'translateY(' + deltaY + 'px)';
    if (deltaY > 8) e.preventDefault();
  }

  function onDragEnd(e) {
    if (!dragging) return;
    dragging = false;
    panneauEl.style.transition = '';
    panneauEl.style.transform  = '';
    if (e.changedTouches[0].clientY - startY > 100) {
      closeMobile();
    }
  }

  if (handle) {
    handle.addEventListener('touchstart', onDragStart, { passive: true });
    handle.addEventListener('touchmove',  onDragMove,  { passive: false });
    handle.addEventListener('touchend',   onDragEnd,   { passive: true });
    handle.addEventListener('click', function () {
      if (isMobile()) closeMobile();
    });
  }
})();

/* ══════════════════════════════════════════
   Sélection de ligne (onglet Lignes)
══════════════════════════════════════════ */
(function () {
  const listeLignes      = document.getElementById('liste-lignes-modal');
  const filtreInput      = document.getElementById('filtre-modal-ligne');
  const btnVoirToutes    = document.getElementById('btn-voir-toutes-lignes');
  const filtreActif      = document.getElementById('filtre-ligne-actif');
  const filtreLabel      = document.getElementById('filtre-ligne-label');
  const btnReset         = document.getElementById('btn-reset-filtre');
  const vueLignes        = document.getElementById('modal-vue-lignes');
  const vueArrets        = document.getElementById('modal-vue-arrets');
  const btnRetour        = document.getElementById('btn-modal-retour');
  const btnFiltrer       = document.getElementById('btn-modal-filtrer');
  const arretsBadge      = document.getElementById('modal-arrets-badge');
  const arretsRoute      = document.getElementById('modal-arrets-route');
  const arretsNb         = document.getElementById('modal-arrets-nb');
  const listeArretsLigne = document.getElementById('liste-arrets-ligne');

  let toutesLesLignes = [];

  fetch(API_LIGNES_URL)
    .then(r => r.json())
    .then(data => { toutesLesLignes = data; afficherLignes(data); })
    .catch(() => {
      listeLignes.innerHTML =
        '<li class="liste-vide"><i class="bi bi-wifi-off me-2"></i>Impossible de charger les lignes</li>';
    });

  filtreInput.addEventListener('input', function () {
    const q = this.value.toLowerCase();
    afficherLignes(toutesLesLignes.filter(l =>
      String(l.numero_ligne).toLowerCase().includes(q) ||
      l.point_depart.toLowerCase().includes(q)  ||
      l.point_arrivee.toLowerCase().includes(q)
    ));
  });

  btnVoirToutes.addEventListener('click', resetFiltre);
  btnReset.addEventListener('click', resetFiltre);

  function afficherLignes(lignes) {
    if (lignes.length === 0) {
      listeLignes.innerHTML =
        '<li class="liste-vide"><i class="bi bi-search me-2"></i>Aucune ligne trouvée</li>';
      return;
    }
    listeLignes.innerHTML = lignes.map(l => `
      <li class="ligne-item" data-id="${l.id}">
        <div class="ligne-badge-numero">
          <i class="bi bi-bus-front-fill" style="font-size:0.8rem"></i>
          <span>${l.numero_ligne}</span>
        </div>
        <div class="ligne-item-body">
          <div class="ligne-item-route">
            <span class="ligne-dot ligne-dot-dep"></span>
            <span class="ligne-terminus-dep">${l.point_depart}</span>
            <i class="bi bi-arrow-right ligne-route-arrow"></i>
            <span class="ligne-dot ligne-dot-arr"></span>
            <span class="ligne-terminus-arr">${l.point_arrivee}</span>
          </div>
          <div class="ligne-item-meta">
            <i class="bi bi-pin-map"></i>${l.arrets ? l.arrets.length : 0} arrêts
          </div>
        </div>
        <i class="bi bi-chevron-right ligne-item-chevron"></i>
      </li>
    `).join('');

    listeLignes.querySelectorAll('.ligne-item').forEach(item => {
      item.addEventListener('click', function () {
        const ligne = toutesLesLignes.find(l => l.id === parseInt(this.dataset.id));
        if (ligne) afficherArretsLigne(ligne);
      });
    });
  }

  function afficherArretsLigne(ligne) {
    vueLignes.hidden = true;
    vueArrets.hidden = false;
    arretsBadge.textContent = ligne.numero_ligne;
    arretsRoute.textContent = `${ligne.point_depart} → ${ligne.point_arrivee}`;
    const arrets = ligne.arrets || [];
    arretsNb.textContent = `${arrets.length} arrêt${arrets.length !== 1 ? 's' : ''}`;
    listeArretsLigne.innerHTML = arrets.length === 0
      ? '<li class="liste-vide"><i class="bi bi-pin-map me-2"></i>Aucun arrêt défini</li>'
      : arrets.map((a, i) => `
          <li class="arret-ligne-item">
            <span class="arret-ligne-num">${i + 1}</span>
            <span class="arret-ligne-nom">${a.nom_arret}</span>
          </li>`).join('');
    vueArrets.dataset.ligneId  = ligne.id;
    vueArrets.dataset.ligneNum = ligne.numero_ligne;
  }

  btnRetour.addEventListener('click', function () {
    vueArrets.hidden = true;
    vueLignes.hidden = false;
  });

  btnFiltrer.addEventListener('click', function () {
    appliquerFiltreLigne(vueArrets.dataset.ligneId, vueArrets.dataset.ligneNum);
    vueArrets.hidden = true;
    vueLignes.hidden = false;
    document.querySelector('.panneau-tab[data-tab="trajet"]').click();
  });

  function appliquerFiltreLigne(id, numero) {
    filtreLabel.textContent = `Ligne ${numero}`;
    filtreActif.hidden      = false;
    const url = new URL(window.location);
    url.searchParams.set('ligne', numero);
    window.history.replaceState({}, '', url);
    document.dispatchEvent(new CustomEvent('ligne:selectionnee', {
      detail: { id: id, numero_ligne: numero }
    }));
  }

  function resetFiltre() {
    filtreActif.hidden      = true;
    filtreLabel.textContent = '—';
    filtreInput.value       = '';
    const url = new URL(window.location);
    url.searchParams.delete('ligne');
    window.history.replaceState({}, '', url);
    document.dispatchEvent(new CustomEvent('ligne:reset'));
  }

  const _ligneParam = new URLSearchParams(window.location.search).get('ligne');
  if (_ligneParam) {
    fetch(API_LIGNES_URL)
      .then(r => r.json())
      .then(data => {
        toutesLesLignes = data;
        const match = data.find(l =>
          l.numero_ligne === _ligneParam || String(l.id) === _ligneParam
        );
        if (match) appliquerFiltreLigne(match.id, match.numero_ligne);
      });
  }
})();

/* ══════════════════════════════════════════
   Itinéraire (onglet Mon trajet)
══════════════════════════════════════════ */
(function () {
  const filtreDep     = document.getElementById('filtre-arret-depart');
  const listeDepEl    = document.getElementById('liste-arrets-depart');
  const inputDep      = document.getElementById('itin-depart-input');
  const badgeDep      = document.getElementById('badge-depart');
  const badgeDepNom   = document.getElementById('badge-depart-nom');
  const btnResetDep   = document.getElementById('btn-reset-depart');
  const filtreArr     = document.getElementById('filtre-arret-arrivee');
  const listeArrEl    = document.getElementById('liste-arrets-arrivee');
  const inputArr      = document.getElementById('itin-arrivee-input');
  const badgeArr      = document.getElementById('badge-arrivee');
  const badgeArrNom   = document.getElementById('badge-arrivee-nom');
  const btnResetArr   = document.getElementById('btn-reset-arrivee');
  const erreurDiv     = document.getElementById('itin-erreur');
  const btnChercher   = document.getElementById('btn-chercher-itineraire');
  const resultatsDiv  = document.getElementById('itin-resultats');
  const nbRoutesEl    = document.getElementById('itin-nb-routes');
  const listeRoutesEl = document.getElementById('liste-routes-itin');
  const btnActualiser = document.getElementById('btn-actualiser-itin');
  const btnGeolocate  = document.getElementById('btn-geolocate');

  let tousLesArrets  = [];
  let departChoisi   = null;
  let arriveeChoisie = null;

  fetch(API_ARRETS_URL)
    .then(r => r.json())
    .then(data => { tousLesArrets = data; })
    .catch(() => afficherErreur('Impossible de charger les arrêts.'));

  /* ─── Départ ─── */
  filtreDep.addEventListener('input', function () {
    const q = this.value.toLowerCase().trim();
    listeDepEl.hidden = !q;
    if (!q) return;
    afficherDropdown(listeDepEl,
      tousLesArrets.filter(a => a.nom_arret.toLowerCase().includes(q)),
      choisirDepart);
  });

  function choisirDepart(arret) {
    departChoisi = arret;
    badgeDepNom.textContent = arret.nom_arret;
    inputDep.hidden = true; listeDepEl.hidden = true; badgeDep.hidden = false;
    majBtnChercher(); cacherResultats();
  }

  btnResetDep.addEventListener('click', function () {
    departChoisi = null;
    inputDep.hidden = false; badgeDep.hidden = true; filtreDep.value = '';
    filtreDep.focus(); majBtnChercher(); cacherResultats();
  });

  /* ─── Arrivée ─── */
  filtreArr.addEventListener('input', function () {
    const q = this.value.toLowerCase().trim();
    listeArrEl.hidden = !q;
    if (!q) return;
    const base = departChoisi
      ? tousLesArrets.filter(a => a.id !== departChoisi.id)
      : tousLesArrets;
    afficherDropdown(listeArrEl, base.filter(a => a.nom_arret.toLowerCase().includes(q)), choisirArrivee);
  });

  function choisirArrivee(arret) {
    arriveeChoisie = arret;
    badgeArrNom.textContent = arret.nom_arret;
    inputArr.hidden = true; listeArrEl.hidden = true; badgeArr.hidden = false;
    majBtnChercher(); cacherResultats();
  }

  btnResetArr.addEventListener('click', function () {
    arriveeChoisie = null;
    inputArr.hidden = false; badgeArr.hidden = true; filtreArr.value = '';
    filtreArr.focus(); majBtnChercher(); cacherResultats();
  });

  /* ─── Swap départ ↔ arrivée ─── */
  const btnSwap = document.getElementById('btn-swap');
  if (btnSwap) {
    btnSwap.addEventListener('click', function () {
      const tmp      = departChoisi;
      departChoisi   = arriveeChoisie;
      arriveeChoisie = tmp;

      if (departChoisi) {
        badgeDepNom.textContent = departChoisi.nom_arret;
        inputDep.hidden = true; listeDepEl.hidden = true; badgeDep.hidden = false;
      } else {
        inputDep.hidden = false; badgeDep.hidden = true; filtreDep.value = '';
      }

      if (arriveeChoisie) {
        badgeArrNom.textContent = arriveeChoisie.nom_arret;
        inputArr.hidden = true; listeArrEl.hidden = true; badgeArr.hidden = false;
      } else {
        inputArr.hidden = false; badgeArr.hidden = true; filtreArr.value = '';
      }

      majBtnChercher();
      cacherResultats();
    });
  }

  /* ─── Géolocalisation ─── */
  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371, toRad = d => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  }

  btnGeolocate.addEventListener('click', function () {
    if (!navigator.geolocation) { afficherErreur('Géolocalisation non supportée.'); return; }
    const icone = btnGeolocate.querySelector('i');
    btnGeolocate.disabled = true;
    icone.className = 'bi bi-arrow-repeat geo-spin';

    function trouverLePlusProche(lat, lon) {
      let closest = null, minDist = Infinity;
      tousLesArrets.forEach(a => {
        const d = haversine(lat, lon, a.latitude, a.longitude);
        if (d < minDist) { minDist = d; closest = a; }
      });
      if (closest) choisirDepart(closest);
      btnGeolocate.disabled = false;
      icone.className = 'bi bi-crosshair';
    }

    navigator.geolocation.getCurrentPosition(
      function (pos) {
        if (tousLesArrets.length > 0) {
          trouverLePlusProche(pos.coords.latitude, pos.coords.longitude);
        } else {
          fetch(API_ARRETS_URL)
            .then(r => r.json())
            .then(data => { tousLesArrets = data; trouverLePlusProche(pos.coords.latitude, pos.coords.longitude); })
            .catch(() => { afficherErreur('Erreur de chargement.'); btnGeolocate.disabled = false; icone.className = 'bi bi-crosshair'; });
        }
      },
      function () {
        afficherErreur('Position refusée.');
        btnGeolocate.disabled = false;
        icone.className = 'bi bi-crosshair';
      },
      { timeout: 8000 }
    );
  });

  /* ─── Utilitaires ─── */
  function afficherDropdown(liste, arrets, onSelect) {
    if (arrets.length === 0) {
      liste.innerHTML = '<li class="liste-vide"><i class="bi bi-search me-2"></i>Aucun arrêt trouvé</li>';
      return;
    }
    liste.innerHTML = arrets.slice(0, 7).map(a =>
      `<li class="arret-item" data-id="${a.id}"><i class="bi bi-pin-map me-2 text-muted"></i>${a.nom_arret}</li>`
    ).join('');
    liste.querySelectorAll('.arret-item').forEach(item => {
      item.addEventListener('click', function () {
        const arret = arrets.find(a => a.id == this.dataset.id);
        if (arret) onSelect(arret);
      });
    });
  }

  function majBtnChercher() { btnChercher.disabled = !(departChoisi && arriveeChoisie); }

  function cacherResultats() {
    resultatsDiv.hidden = true;
    erreurDiv.hidden    = true;
    document.dispatchEvent(new CustomEvent('itineraire:reset'));
  }

  function afficherErreur(msg) {
    erreurDiv.textContent = msg;
    erreurDiv.hidden      = false;
    resultatsDiv.hidden   = true;
  }

  /* ─── Recherche ─── */
  function lancerRecherche() {
    if (!departChoisi || !arriveeChoisie) return;
    btnChercher.disabled  = true;
    btnChercher.innerHTML = '<div class="spinner-border spinner-border-sm me-2" role="status"></div>Recherche…';
    btnActualiser.disabled = true;
    btnActualiser.querySelector('i').className = 'bi bi-arrow-repeat geo-spin';
    erreurDiv.hidden = true;

    fetch(`${API_ITINERAIRE_URL}?depart=${departChoisi.id}&arrivee=${arriveeChoisie.id}`)
      .then(r => r.json())
      .then(data => { data.erreur ? afficherErreur(data.erreur) : afficherResultats(data); })
      .catch(() => afficherErreur('Erreur de connexion.'))
      .finally(() => {
        btnChercher.disabled  = false;
        btnChercher.innerHTML = '<i class="bi bi-search me-2"></i>Trouver les tatas';
        btnActualiser.disabled = false;
        btnActualiser.querySelector('i').className = 'bi bi-arrow-clockwise';
      });
  }

  btnChercher.addEventListener('click', lancerRecherche);
  btnActualiser.addEventListener('click', lancerRecherche);

  /* ─── Affichage multi-routes ─── */
  function afficherResultats(data) {
    const { routes, arret_depart, arret_arrivee } = data;
    const statutLabel = { avant_depart: 'En approche', en_route: 'En route', apres_arrivee: 'Passé' };
    const statutCss   = { avant_depart: 'tata-trajet-avant', en_route: 'tata-trajet-enroute', apres_arrivee: 'tata-trajet-apres' };

    if (nbRoutesEl) nbRoutesEl.textContent =
      `${routes.length} itinéraire${routes.length > 1 ? 's' : ''} trouvé${routes.length > 1 ? 's' : ''}`;

    listeRoutesEl.innerHTML = routes.map((route, idx) => {
      const estMeilleur = idx === 0;
      const typLabel  = route.type === 'direct' ? 'Direct' : 'Correspondance';
      const typIcon   = route.type === 'direct' ? 'bi-arrow-right-circle-fill' : 'bi-shuffle';
      const pillCss   = route.type === 'direct' ? 'pill-direct' : 'pill-transfer';

      const badgesHtml = route.segments.map((s, si) =>
        `<span class="ligne-badge-mini">${s.ligne.numero_ligne}</span>` +
        (si < route.segments.length - 1
          ? '<i class="bi bi-arrow-right" style="color:#94a3b8;font-size:.6rem"></i>'
          : '')
      ).join('');

      const segmentsHtml = route.segments.map((seg, si) => {
        const tatasHtml = seg.tatas.length === 0
          ? '<li class="liste-vide" style="padding:8px 0"><i class="bi bi-bus-front me-2"></i>Aucun tata actif</li>'
          : seg.tatas.slice(0, 3).map(t => {
              const etaDep = t.eta_depart_minutes != null
                ? `~${Math.round(t.eta_depart_minutes)} min` : '—';
              const pct = Math.min(t.taux_remplissage, 100);
              return `<li class="tata-route-item">
                <div class="tata-itin-row">
                  <div class="tata-itin-bus-icone badge-${t.statut_bord}"><i class="bi bi-bus-front-fill"></i></div>
                  <div class="tata-itin-details">
                    <div class="tata-itin-top">
                      <span class="tata-immat">${t.immatriculation}</span>
                      <span class="tata-itin-eta-inline">
                        <i class="bi bi-circle-fill" style="color:#22c55e;font-size:.4rem"></i> ${etaDep}
                      </span>
                    </div>
                    <div class="tata-itin-badges">
                      <span class="tata-badge badge-${t.statut_bord}">
                        <i class="bi bi-people-fill" style="font-size:.65rem"></i>
                        ${t.passagers_bord} / ${t.capacite_max}
                      </span>
                      <span class="tata-statut-trajet statut-${t.statut_trajet}">${statutLabel[t.statut_trajet] || ''}</span>
                    </div>
                    <div class="tata-trajet-route ${statutCss[t.statut_trajet] || ''}">
                      <div class="tata-trajet-terminal tata-trajet-d" title="${seg.arret_depart.nom_arret}">D</div>
                      <div class="tata-trajet-ligne" style="--progress:${t.progression_pct}%">
                        <div class="tata-trajet-dot" style="left:${t.progression_pct}%"></div>
                      </div>
                      <div class="tata-trajet-terminal tata-trajet-a" title="${seg.arret_arrivee.nom_arret}">A</div>
                    </div>
                  </div>
                </div>
                <div class="tata-barre-wrapper">
                  <div class="tata-barre barre-${t.statut_bord}" style="width:${pct}%"></div>
                </div>
              </li>`;
            }).join('');

        const nbInter = seg.arrets_intermediaires.length;
        const interHtml = nbInter > 0
          ? `<details class="rt-inter">
              <summary>
                <span class="rt-inter-count">${nbInter} arrêt${nbInter > 1 ? 's' : ''} intermédiaire${nbInter > 1 ? 's' : ''}</span>
                <i class="bi bi-chevron-down rt-chevron"></i>
              </summary>
              <ul class="rt-inter-list">
                ${seg.arrets_intermediaires.map(a => `<li><i class="bi bi-dot"></i>${a.nom}</li>`).join('')}
              </ul>
            </details>`
          : '<div style="margin:1px 0 1px 5px;border-left:2px solid #e2e8f0;height:14px;"></div>';

        const transferHtml = si < route.segments.length - 1
          ? `<div class="route-transfer">
              <i class="bi bi-person-walking"></i>
              ~${Math.round((route.marche_km || 0) * 1000)} m à pied jusqu'à la correspondance
            </div>`
          : '';

        return `<div class="route-segment">
          <div class="rt-row rt-dep">
            <div class="rt-dot-dep"></div>
            <span class="rt-stop-name">${seg.arret_depart.nom_arret}</span>
            <span class="ligne-badge-mini" style="flex-shrink:0">${seg.ligne.numero_ligne}</span>
          </div>
          ${interHtml}
          <div class="rt-row rt-arr">
            <div class="rt-dot-arr"></div>
            <span class="rt-stop-name">${seg.arret_arrivee.nom_arret}</span>
          </div>
          <ul class="liste-tatas-route mt-2">${tatasHtml}</ul>
          ${transferHtml}
        </div>`;
      }).join('');

      return `<div class="route-card${estMeilleur ? ' route-card-meilleur' : ''}" data-route-idx="${idx}">
        ${estMeilleur ? '<div class="route-card-tag"><i class="bi bi-star-fill"></i>Recommandé</div>' : ''}
        <div class="route-card-head">
          <div class="route-lignes">${badgesHtml}</div>
          <div class="route-card-meta">
            <span class="route-type-pill ${pillCss}"><i class="bi ${typIcon}"></i>${typLabel}</span>
            <span class="route-infos">${route.distance_km} km · ${route.nb_arrets} arrêt${route.nb_arrets > 1 ? 's' : ''}${route.marche_km ? ' · ' + Math.round(route.marche_km * 1000) + ' m à pied' : ''}</span>
          </div>
        </div>
        <div class="route-segments-detail">${segmentsHtml}</div>
        <div class="route-card-footer">
          <button class="btn-choisir-route" data-route-idx="${idx}">
            <i class="bi bi-check2-circle"></i>Choisir cet itinéraire
          </button>
        </div>
      </div>`;
    }).join('');

    listeRoutesEl.querySelectorAll('.btn-choisir-route').forEach(btn => {
      btn.addEventListener('click', function () {
        const route = routes[parseInt(this.dataset.routeIdx)];
        document.dispatchEvent(new CustomEvent('itineraire:trouve', {
          detail: { ligne_id: route.segments[0].ligne.id, arret_depart, arret_arrivee, segments: route.segments }
        }));
        listeRoutesEl.querySelectorAll('.route-card').forEach(c => c.classList.remove('route-card-selected'));
        this.closest('.route-card').classList.add('route-card-selected');
      });
    });

    resultatsDiv.hidden = false;
  }
})();

/* ══════════════════════════════════════
   Onglet Près de moi
══════════════════════════════════════ */
(function () {
  const btnTrouver  = document.getElementById('btn-trouver-proches');
  const btnRetry    = document.getElementById('btn-retry-proches');
  const intro       = document.getElementById('proches-intro');
  const loading     = document.getElementById('proches-loading');
  const resultats   = document.getElementById('proches-resultats');
  const arretInfo   = document.getElementById('proches-arret-info');
  const listeBuses  = document.getElementById('proches-liste-buses');
  const erreurEl    = document.getElementById('proches-erreur');

  const COULEURS = { vide: '#198754', moyen: '#eab308', plein: '#f97316', surcharge: '#dc3545' };
  const LABELS   = { vide: 'Vide', moyen: 'Moyen', plein: 'Plein', surcharge: 'Surchargé' };

  function rechercherBuses() {
    intro.hidden     = true;
    resultats.hidden = true;
    erreurEl.hidden  = true;
    loading.hidden   = false;

    if (!navigator.geolocation) {
      afficherErreur('Géolocalisation non supportée sur ce navigateur.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        fetch('/api/buses-proches/?lat=' + pos.coords.latitude + '&lng=' + pos.coords.longitude)
          .then(function (r) { return r.json(); })
          .then(afficherResultats)
          .catch(function () { afficherErreur('Erreur de connexion au serveur.'); });
      },
      function () { afficherErreur('Position refusée. Activez la géolocalisation dans votre navigateur.'); },
      { timeout: 8000 }
    );
  }

  function afficherResultats(data) {
    loading.hidden = true;
    if (!data.arret_proche) {
      afficherErreur('Aucun arrêt trouvé près de vous. Ajoutez des arrêts depuis le tableau de bord.');
      return;
    }
    const a = data.arret_proche;
    const distLabel = a.distance_km < 1
      ? Math.round(a.distance_km * 1000) + ' m'
      : a.distance_km.toFixed(2) + ' km';

    arretInfo.innerHTML =
      '<div style="background:#eff6ff;border-radius:12px;padding:.875rem 1rem;border:1px solid #bfdbfe;">' +
        '<div style="font-size:.68rem;color:#1d4ed8;font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:.25rem;">Arrêt le plus proche</div>' +
        '<div style="font-weight:800;font-size:1rem;color:#1e293b;">' + a.nom_arret + '</div>' +
        '<div style="font-size:.76rem;color:#64748b;margin-top:.2rem;">' +
          '<i class="bi bi-geo-alt-fill me-1" style="color:#3b82f6;"></i>' + distLabel + ' de vous' +
          ' &nbsp;·&nbsp; Ligne ' + a.ligne_numero +
        '</div>' +
      '</div>';

    if (!data.buses.length) {
      listeBuses.innerHTML =
        '<div style="text-align:center;padding:1.5rem 0;color:#94a3b8;font-size:.84rem;">' +
          '<i class="bi bi-bus-front" style="font-size:2rem;display:block;margin-bottom:.5rem;"></i>' +
          'Aucun bus détecté à proximité.' +
        '</div>';
    } else {
      listeBuses.innerHTML = data.buses.map(function (bus) {
        const pct   = Math.min(Math.round((bus.passagers_bord / bus.capacite_max) * 100), 100);
        const color = COULEURS[bus.statut_bord] || '#6c757d';
        const label = LABELS[bus.statut_bord]   || bus.statut_bord;
        const eta   = bus.eta_minutes != null ? '~' + Math.round(bus.eta_minutes) + ' min' : 'À l\'arrêt';
        const alerte = bus.statut_bord === 'surcharge'
          ? '<div style="font-size:.74rem;color:#dc3545;margin-top:.35rem;font-weight:600;">' +
              '<i class="bi bi-exclamation-triangle-fill me-1"></i>Surchargé — un prochain bus arrive bientôt' +
            '</div>'
          : '';
        return '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:.875rem;margin-bottom:.625rem;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.5rem;">' +
            '<div style="display:flex;align-items:center;gap:.5rem;">' +
              '<div style="background:#1558d6;color:#fff;border-radius:8px;padding:.2rem .6rem;font-weight:800;font-size:.85rem;min-width:36px;text-align:center;">L' + bus.ligne_numero + '</div>' +
              '<span style="font-size:.8rem;font-weight:600;color:#374151;font-family:monospace;">' + bus.immatriculation + '</span>' +
            '</div>' +
            '<span style="background:' + color + '22;color:' + color + ';border-radius:99px;padding:.2rem .65rem;font-size:.72rem;font-weight:700;">' + label + '</span>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.35rem;">' +
            '<div style="flex:1;height:6px;background:#e9ecef;border-radius:99px;overflow:hidden;">' +
              '<div style="width:' + pct + '%;height:100%;background:' + color + ';border-radius:99px;transition:width .3s;"></div>' +
            '</div>' +
            '<span style="font-size:.74rem;color:#64748b;white-space:nowrap;">' + bus.passagers_bord + '/' + bus.capacite_max + '</span>' +
          '</div>' +
          '<div style="font-size:.78rem;color:#64748b;display:flex;align-items:center;gap:.35rem;">' +
            '<i class="bi bi-clock-fill" style="color:#3b82f6;font-size:.65rem;"></i>' +
            '<strong style="color:#1e293b;">' + eta + '</strong>' +
          '</div>' +
          alerte +
        '</div>';
      }).join('');
    }

    resultats.hidden = false;
  }

  function afficherErreur(msg) {
    loading.hidden  = true;
    intro.hidden    = false;
    erreurEl.textContent = msg;
    erreurEl.hidden = false;
  }

  btnTrouver.addEventListener('click', rechercherBuses);
  btnRetry.addEventListener('click', rechercherBuses);
})();
