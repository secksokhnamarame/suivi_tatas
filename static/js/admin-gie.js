mapboxgl.accessToken = 'VOTRE_TOKEN_MAPBOX_ICI';
const API = '/api';
let accessToken  = sessionStorage.getItem('access_token')  || localStorage.getItem('access_token');
let refreshToken = sessionStorage.getItem('refresh_token') || localStorage.getItem('refresh_token');

// État global
let miniMap = null;
let miniMarkers = {};
let histoMap = null;
let allProprietaires = [];
let allLignes = [];
let allGestionTatas = [];
let flotteData = [];
let alerteEnCoursId = null;

if (!accessToken) { window.location.href = '/login/'; }

// ════════════════════════════════════════════════════
// FETCH JWT avec auto-refresh
// ════════════════════════════════════════════════════
async function apiFetch(url, options = {}) {
  options.headers = {
    ...options.headers,
    'Authorization': 'Bearer ' + accessToken,
    'Content-Type': 'application/json',
  };
  let resp = await fetch(url, options);
  if (resp.status === 401 && refreshToken) {
    const ref = await fetch(`${API}/token/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: refreshToken }),
    });
    if (ref.ok) {
      const d = await ref.json();
      accessToken = d.access;
      sessionStorage.setItem('access_token', accessToken);
      localStorage.setItem('access_token', accessToken);
      options.headers['Authorization'] = 'Bearer ' + accessToken;
      resp = await fetch(url, options);
    } else {
      window.location.href = '/login/';
      return null;
    }
  }
  return resp;
}

// ════════════════════════════════════════════════════
// NAVIGATION SIDEBAR
// ════════════════════════════════════════════════════
const SECTIONS = ['overview', 'flotte', 'alertes', 'proprietaires', 'gestion-flotte', 'historique'];

document.querySelectorAll('.sidebar-link[data-section]').forEach(link => {
  link.addEventListener('click', function (e) {
    e.preventDefault();
    const target = this.dataset.section;
    document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
    this.classList.add('active');
    SECTIONS.forEach(s => {
      document.getElementById('section-' + s).hidden = (s !== target);
    });
    if (target === 'flotte')          loadFlotte();
    if (target === 'alertes')         loadAlertes();
    if (target === 'proprietaires')   loadProprietaires();
    if (target === 'gestion-flotte')  loadGestionFlotte();
    if (target === 'historique')      initHistoriqueSection();
  });
});

document.getElementById('refreshBtn').addEventListener('click', () => {
  loadStats();
  updateMiniMap();
});

// ════════════════════════════════════════════════════
// PROFIL
// ════════════════════════════════════════════════════
async function loadProfil() {
  const resp = await apiFetch(`${API}/me/`);
  if (!resp) return;
  const user = await resp.json();

  if (user.role === 'super_admin') {
    window.location.href = '/super-admin/';
    return;
  }
  if (user.role === 'proprietaire') {
    window.location.href = '/dashboard/';
    return;
  }

  const nom = (user.first_name && user.last_name)
    ? user.first_name + ' ' + user.last_name
    : user.username;

  document.getElementById('sidebarUsername').textContent = nom;
  document.getElementById('sidebarGie').textContent = user.gie_nom || '';
  document.getElementById('welcomeTitle').textContent = 'Bonjour, ' + (user.first_name || user.username);
  document.getElementById('welcomeSub').textContent = 'GIE : ' + (user.gie_nom || '—');
}

// ════════════════════════════════════════════════════
// STATISTIQUES
// ════════════════════════════════════════════════════
async function loadStats() {
  const resp = await apiFetch(`${API}/stats/`);
  if (!resp) return;
  const d = await resp.json();

  document.getElementById('statTatas').textContent    = d.tatas_actifs     ?? '—';
  document.getElementById('statSurcharges').textContent = d.tatas_en_surcharge ?? '0';
  document.getElementById('statAlertes').textContent  = d.alertes_nouvelles ?? '0';
  document.getElementById('statHorsLigne').textContent = d.tatas_hors_ligne ?? '0';

  const nbAl = d.alertes_nouvelles ?? 0;
  const badgeAl = document.getElementById('badge-alertes');
  badgeAl.textContent = nbAl;
  badgeAl.classList.toggle('d-none', nbAl === 0);

  const nbHL = d.tatas_hors_ligne ?? 0;
  const badgeHL = document.getElementById('badge-hors-ligne');
  badgeHL.textContent = nbHL;
  badgeHL.classList.toggle('d-none', nbHL === 0);
}

// ════════════════════════════════════════════════════
// GRAPHIQUE passagers par heure (Chart.js)
// ════════════════════════════════════════════════════
let chartPassagers = null;

async function loadChart() {
  const resp = await apiFetch(`${API}/stats/`);
  if (!resp) return;
  const d = await resp.json();

  const heures   = d.passagers_par_heure || {};
  const labels   = Array.from({length: 24}, (_, i) => i + 'h');
  const donnees  = labels.map((_, i) => heures[i] ?? 0);
  const max      = Math.max(...donnees, 1);

  if (chartPassagers) chartPassagers.destroy();
  const ctx = document.getElementById('chartPassagers').getContext('2d');
  chartPassagers = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Passagers',
        data: donnees,
        backgroundColor: donnees.map(v => v === max ? '#0d6efd' : '#0d6efd40'),
        borderRadius: 6,
        borderSkipped: false,
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1 } },
        x: { grid: { display: false } }
      }
    }
  });
}

// ════════════════════════════════════════════════════
// MINI CARTE Mapbox
// ════════════════════════════════════════════════════
function initMiniMap() {
  if (miniMap) return;
  miniMap = new mapboxgl.Map({
    container: 'mini-map',
    style: 'mapbox://styles/mapbox/streets-v12',
    center: [-17.4441, 14.6937],
    zoom: 12,
  });
  miniMap.addControl(new mapboxgl.NavigationControl(), 'top-right');
  miniMap.on('load', () => { miniMap.resize(); updateMiniMap(); });
}

function updateMiniMap() {
  apiFetch(`${API}/tatas/`)
    .then(r => r ? r.json() : [])
    .then(tatas => {
      Object.values(miniMarkers).forEach(m => m.remove());
      miniMarkers = {};
      tatas.forEach(t => {
        if (!t.derniere_donnee) return;
        const { latitude: lat, longitude: lng, statut_bord } = t.derniere_donnee;
        const colors = { surcharge: '#dc3545', plein: '#fd7e14', moyen: '#ffc107', vide: '#198754' };
        const color  = colors[statut_bord] || '#6c757d';
        const el     = document.createElement('div');
        el.style.cssText = 'width:30px;height:30px;background:' + color +
          ';border-radius:8px;border:2px solid rgba(255,255,255,.85);box-shadow:0 2px 8px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;cursor:pointer';
        el.innerHTML = '<i class="bi bi-bus-front-fill" style="color:#fff;font-size:13px;"></i>';
        const popup = new mapboxgl.Popup({ offset: 22 }).setHTML(
          `<div style="font-family:Nunito,sans-serif;min-width:150px;">
            <div style="font-weight:700;font-size:.9rem;">${t.tata_id} — ${t.immatriculation}</div>
            <div style="color:${color};font-size:.8rem;font-weight:600;text-transform:capitalize;">${statut_bord}</div>
            <div style="font-size:.78rem;color:#6c757d;">${t.derniere_donnee.passagers_bord} passagers · ${t.derniere_donnee.vitesse.toFixed(1)} km/h</div>
          </div>`
        );
        miniMarkers[t.tata_id] = new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat([lng, lat]).setPopup(popup).addTo(miniMap);
      });
    });
}

// ════════════════════════════════════════════════════
// FLOTTE (lecture temps réel)
// ════════════════════════════════════════════════════
async function loadFlotte() {
  document.getElementById('flotteContainer').innerHTML =
    '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';
  const resp = await apiFetch(`${API}/tatas/`);
  if (!resp) return;
  flotteData = await resp.json();
  afficherFlotte();
}

function afficherFlotte() {
  const filtreStatut = document.getElementById('filtreStatutFlotte').value;
  let data = filtreStatut ? flotteData.filter(t => t.derniere_donnee?.statut_bord === filtreStatut) : flotteData;
  const container = document.getElementById('flotteContainer');

  if (!data.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-bus-front fs-2 mb-2 d-block"></i>Aucun tata actif.</div>';
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>Tata ID</th><th>Immatriculation</th><th>Statut</th><th>Passagers</th><th>Vitesse</th><th>Dernière transmission</th></tr>
      </thead>
      <tbody>
        ${data.map(t => {
          const d    = t.derniere_donnee;
          const st   = d?.statut_bord || 'inconnu';
          const taux = d ? Math.round((d.passagers_bord / t.capacite_max) * 100) : 0;
          const couleur = taux > 100 ? '#dc3545' : taux > 80 ? '#fd7e14' : taux > 50 ? '#ffc107' : '#198754';
          return `<tr>
            <td style="font-weight:700;font-family:monospace;">${t.tata_id}</td>
            <td>${t.immatriculation}</td>
            <td><span class="badge-statut ${st}">${st}</span></td>
            <td>
              ${d ? `<div style="display:flex;align-items:center;gap:.5rem;">
                <div class="prog-bar"><div class="prog-bar-fill" style="width:${Math.min(taux,100)}%;background:${couleur};"></div></div>
                <span style="font-size:.8rem;color:#495057;">${d.passagers_bord}/${t.capacite_max}</span>
              </div>` : '<span class="text-muted">—</span>'}
            </td>
            <td class="text-muted" style="font-size:.85rem;">${d ? d.vitesse.toFixed(1) + ' km/h' : '—'}</td>
            <td class="text-muted" style="font-size:.8rem;">
              ${d ? new Date(d.created_at).toLocaleString('fr-FR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : 'Aucune donnée'}
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

document.getElementById('filtreStatutFlotte').addEventListener('change', afficherFlotte);
document.getElementById('btnResetFlotte').addEventListener('click', () => {
  document.getElementById('filtreStatutFlotte').value = '';
  afficherFlotte();
});
document.getElementById('btnReloadFlotte').addEventListener('click', loadFlotte);

// ════════════════════════════════════════════════════
// ALERTES
// ════════════════════════════════════════════════════
async function loadAlertes() {
  const type   = document.getElementById('filtreTypeAlerte').value;
  const statut = document.getElementById('filtreStatutAlerte').value;
  let url = `${API}/alertes/`;
  const params = [];
  if (type)   params.push('type_alerte=' + type);
  if (statut) params.push('statut_alerte=' + statut);
  if (params.length) url += '?' + params.join('&');

  document.getElementById('alertesContainer').innerHTML =
    '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';

  const resp = await apiFetch(url);
  if (!resp) return;
  const data = await resp.json();

  const nbEl = document.getElementById('alertesCount');
  nbEl.textContent = data.length;
  nbEl.classList.toggle('d-none', data.length === 0);

  const container = document.getElementById('alertesContainer');
  if (!data.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-check-circle text-success fs-2 mb-2 d-block"></i>Aucune alerte pour ce filtre.</div>';
    return;
  }

  const icones = { surcharge: 'bi-exclamation-triangle-fill', hors_ligne: 'bi-wifi-off', reseau: 'bi-router', capteur: 'bi-eye-slash' };

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>Type</th><th>Tata</th><th>Statut</th><th>Date</th><th>Traité par</th><th>Actions</th></tr>
      </thead>
      <tbody>
        ${data.map(a => `<tr>
          <td>
            <span class="badge-alerte ${a.type_alerte}">
              <i class="bi ${icones[a.type_alerte] || 'bi-bell'} me-1"></i>${a.type_alerte.replace('_', ' ')}
            </span>
          </td>
          <td style="font-weight:700;font-family:monospace;">${a.tata_id}</td>
          <td><span class="badge-alerte ${a.statut_alerte}">${a.statut_alerte.replace('_', ' ')}</span></td>
          <td class="text-muted" style="font-size:.8rem;">
            ${new Date(a.created_at).toLocaleString('fr-FR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}
          </td>
          <td class="text-muted" style="font-size:.82rem;">${a.traite_par_username || '—'}</td>
          <td>
            <div class="d-flex gap-1">
              ${a.statut_alerte === 'nouvelle' ? `
                <button class="btn btn-sm btn-outline-warning rounded-pill px-2"
                  onclick="prendreEnCharge(${a.id}, this)" title="Prendre en charge">
                  <i class="bi bi-hand-index"></i>
                </button>` : ''}
              ${a.statut_alerte !== 'traitee' ? `
                <button class="btn btn-sm btn-outline-success rounded-pill px-2"
                  onclick="ouvrirTraiterAlerte(${a.id}, '${a.type_alerte}', '${a.tata_id}')" title="Traiter">
                  <i class="bi bi-check2-circle"></i>
                </button>` : ''}
            </div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

document.getElementById('filtreTypeAlerte').addEventListener('change', loadAlertes);
document.getElementById('filtreStatutAlerte').addEventListener('change', loadAlertes);
document.getElementById('btnReloadAlertes').addEventListener('click', loadAlertes);

async function prendreEnCharge(id, btn) {
  btn.disabled = true;
  const resp = await apiFetch(`${API}/alertes/${id}/prendre-en-charge/`, { method: 'PATCH' });
  if (resp && resp.ok) { loadAlertes(); loadStats(); }
  else btn.disabled = false;
}

function ouvrirTraiterAlerte(id, type, tataId) {
  alerteEnCoursId = id;
  document.getElementById('alerteTraiterInfo').textContent =
    `Alerte ${type.replace('_',' ')} — Tata ${tataId}`;
  document.getElementById('alerteNote').value = '';
  document.getElementById('traiterBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Marquer traitée';
  document.getElementById('traiterBtnSpinner').classList.add('d-none');
  document.getElementById('btnConfirmTraiter').disabled = false;
  new bootstrap.Modal(document.getElementById('modalTraiterAlerte')).show();
}

document.getElementById('btnConfirmTraiter').addEventListener('click', async function () {
  if (!alerteEnCoursId) return;
  document.getElementById('traiterBtnText').classList.add('d-none');
  document.getElementById('traiterBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const note = document.getElementById('alerteNote').value.trim();
    const body = note ? JSON.stringify({ traitement_note: note }) : JSON.stringify({});
    const resp = await apiFetch(`${API}/alertes/${alerteEnCoursId}/traiter/`, { method: 'PATCH', body });
    if (resp && resp.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalTraiterAlerte')).hide();
      loadAlertes();
      loadStats();
      alerteEnCoursId = null;
    }
  } finally {
    document.getElementById('traiterBtnText').classList.remove('d-none');
    document.getElementById('traiterBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

// ════════════════════════════════════════════════════
// PROPRIÉTAIRES — CRUD
// ════════════════════════════════════════════════════
async function loadProprietaires() {
  const container = document.getElementById('proprietairesContainer');
  container.innerHTML = '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';
  const resp = await apiFetch(`${API}/proprietaires/`);
  if (!resp || !resp.ok) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle fs-2 mb-2 d-block text-danger"></i>Erreur de chargement des propriétaires.</div>';
    return;
  }
  allProprietaires = await resp.json();
  afficherProprietaires();
}

function afficherProprietaires() {
  const container = document.getElementById('proprietairesContainer');
  if (!allProprietaires.length) {
    container.innerHTML = `
      <div class="sa-empty">
        <i class="bi bi-people fs-2 mb-2 d-block"></i>
        Aucun propriétaire dans votre GIE.<br>
        <button class="btn btn-primary btn-sm mt-3 rounded-pill"
          onclick="document.getElementById('btnNouveauProprio').click()">
          <i class="bi bi-plus-circle me-1"></i>Créer le premier propriétaire
        </button>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>#</th><th>Identifiant</th><th>Nom complet</th><th>Email</th><th>Téléphone</th><th>Adresse</th><th>Actions</th></tr>
      </thead>
      <tbody>
        ${allProprietaires.map((p, i) => `<tr>
          <td class="text-muted" style="font-size:.8rem;">${i + 1}</td>
          <td style="font-weight:700;">${p.username}</td>
          <td class="text-muted">
            ${p.first_name || p.last_name ? (p.first_name + ' ' + p.last_name).trim() : '—'}
          </td>
          <td class="text-muted" style="font-size:.85rem;">${p.email || '—'}</td>
          <td class="text-muted" style="font-size:.85rem;">${p.telephone || '—'}</td>
          <td class="text-muted" style="font-size:.85rem;">${p.adresse || '—'}</td>
          <td>
            <div class="d-flex gap-1">
              <button class="btn btn-sm btn-outline-primary rounded-pill px-2"
                onclick="ouvrirModifierProprio(${p.id})" title="Modifier">
                <i class="bi bi-pencil"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger rounded-pill px-2"
                onclick="confirmerSupprimer('proprio', ${p.id}, '${(p.username||'').replace(/'/g,"\\'")}')" title="Supprimer">
                <i class="bi bi-trash3"></i>
              </button>
            </div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

document.getElementById('btnNouveauProprio').addEventListener('click', () => {
  document.getElementById('modalProprioTitle').textContent = 'Nouveau propriétaire';
  ['proprioFirstName','proprioLastName','proprioUsername','proprioEmail','proprioTel','proprioAdresse','proprioPassword'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('proprioPasswordLabel').innerHTML = 'Mot de passe <span class="text-danger">*</span>';
  document.getElementById('proprioPasswordHint').textContent = '';
  document.getElementById('proprioFormError').classList.add('d-none');
  document.getElementById('proprioBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Créer le propriétaire';
  document.getElementById('btnSauvegarderProprio').dataset.mode = 'create';
  delete document.getElementById('btnSauvegarderProprio').dataset.proprioId;
  new bootstrap.Modal(document.getElementById('modalProprio')).show();
});

function ouvrirModifierProprio(id) {
  const p = allProprietaires.find(x => x.id === id);
  if (!p) return;
  document.getElementById('modalProprioTitle').textContent = 'Modifier le propriétaire';
  document.getElementById('proprioFirstName').value  = p.first_name || '';
  document.getElementById('proprioLastName').value   = p.last_name  || '';
  document.getElementById('proprioUsername').value   = p.username   || '';
  document.getElementById('proprioEmail').value      = p.email      || '';
  document.getElementById('proprioTel').value        = p.telephone  || '';
  document.getElementById('proprioAdresse').value    = p.adresse    || '';
  document.getElementById('proprioPassword').value   = '';
  document.getElementById('proprioPasswordLabel').innerHTML = 'Nouveau mot de passe';
  document.getElementById('proprioPasswordHint').textContent = 'Laisser vide pour ne pas modifier.';
  document.getElementById('proprioFormError').classList.add('d-none');
  document.getElementById('proprioBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Enregistrer';
  const btn = document.getElementById('btnSauvegarderProprio');
  btn.dataset.mode     = 'edit';
  btn.dataset.proprioId = id;
  new bootstrap.Modal(document.getElementById('modalProprio')).show();
}

document.getElementById('btnSauvegarderProprio').addEventListener('click', async function () {
  const errEl    = document.getElementById('proprioFormError');
  const username = document.getElementById('proprioUsername').value.trim();
  const password = document.getElementById('proprioPassword').value;
  const email    = document.getElementById('proprioEmail').value.trim();
  const first    = document.getElementById('proprioFirstName').value.trim();
  const last     = document.getElementById('proprioLastName').value.trim();
  const tel      = document.getElementById('proprioTel').value.trim();
  const adresse  = document.getElementById('proprioAdresse').value.trim();

  if (!username) {
    errEl.textContent = 'L\'identifiant est obligatoire.';
    errEl.classList.remove('d-none');
    return;
  }
  if (this.dataset.mode === 'create' && !password) {
    errEl.textContent = 'Le mot de passe est obligatoire à la création.';
    errEl.classList.remove('d-none');
    return;
  }
  errEl.classList.add('d-none');

  document.getElementById('proprioBtnText').classList.add('d-none');
  document.getElementById('proprioBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const payload = { username, email, first_name: first, last_name: last, telephone: tel, adresse };
    if (password) payload.password = password;

    const mode = this.dataset.mode;
    const id   = this.dataset.proprioId;
    const url  = mode === 'edit' ? `${API}/proprietaires/${id}/` : `${API}/proprietaires/`;
    const meth = mode === 'edit' ? 'PATCH' : 'POST';

    const resp = await apiFetch(url, { method: meth, body: JSON.stringify(payload) });
    if (resp && resp.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalProprio')).hide();
      loadProprietaires();
    } else {
      const err = await resp.json();
      const msg = Object.entries(err).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ');
      errEl.textContent = msg;
      errEl.classList.remove('d-none');
    }
  } finally {
    document.getElementById('proprioBtnText').classList.remove('d-none');
    document.getElementById('proprioBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

// ════════════════════════════════════════════════════
// GESTION FLOTTE — CRUD Tatas
// ════════════════════════════════════════════════════
async function loadGestionFlotte() {
  document.getElementById('gestionFlotteContainer').innerHTML =
    '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';

  const container = document.getElementById('gestionFlotteContainer');

  const [tatasResp, propriosResp, lignesResp] = await Promise.all([
    apiFetch(`${API}/gestion-tatas/`),
    apiFetch(`${API}/proprietaires/`),
    fetch(`${API}/lignes/`).then(r => r.json()).catch(() => []),
  ]);

  if (!tatasResp || !tatasResp.ok) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle fs-2 mb-2 d-block text-danger"></i>Erreur de chargement de la flotte.</div>';
    return;
  }
  allGestionTatas = await tatasResp.json();
  if (propriosResp && propriosResp.ok) allProprietaires = await propriosResp.json();
  allLignes = Array.isArray(lignesResp) ? lignesResp : [];

  afficherGestionFlotte();
}

function afficherGestionFlotte() {
  const container = document.getElementById('gestionFlotteContainer');

  if (!allGestionTatas.length) {
    container.innerHTML = `
      <div class="sa-empty">
        <i class="bi bi-bus-front fs-2 mb-2 d-block"></i>
        Aucun tata dans votre flotte.<br>
        <button class="btn btn-primary btn-sm mt-3 rounded-pill"
          onclick="document.getElementById('btnNouveauTata').click()">
          <i class="bi bi-plus-circle me-1"></i>Ajouter le premier tata
        </button>
      </div>`;
    return;
  }

  const proprioById = {};
  allProprietaires.forEach(p => { proprioById[p.id] = p.username; });
  const ligneById = {};
  allLignes.forEach(l => { ligneById[l.id] = l.numero_ligne; });

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>Tata ID</th><th>Immatriculation</th><th>Capacité</th><th>Statut</th><th>Propriétaire</th><th>Ligne</th><th>Actions</th></tr>
      </thead>
      <tbody>
        ${allGestionTatas.map(t => `<tr>
          <td style="font-weight:700;font-family:monospace;">${t.tata_id}</td>
          <td>${t.immatriculation}</td>
          <td class="text-muted">${t.capacite_max} places</td>
          <td><span class="badge-statut ${t.statut_tata}">${t.statut_tata}</span></td>
          <td class="text-muted" style="font-size:.85rem;">
            ${t.proprietaire ? (proprioById[t.proprietaire] || t.proprietaire) : '—'}
          </td>
          <td class="text-muted" style="font-size:.85rem;">
            ${t.ligne ? ('Ligne ' + (ligneById[t.ligne] || t.ligne)) : '—'}
          </td>
          <td>
            <div class="d-flex gap-1">
              <button class="btn btn-sm btn-outline-primary rounded-pill px-2"
                onclick="ouvrirModifierTata('${t.tata_id}')" title="Modifier">
                <i class="bi bi-pencil"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger rounded-pill px-2"
                onclick="confirmerSupprimer('tata', '${t.tata_id}', '${(t.tata_id||'').replace(/'/g,"\\'")}')" title="Supprimer">
                <i class="bi bi-trash3"></i>
              </button>
            </div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

function peuplerSelectsProprioBetLigne() {
  const selProprio = document.getElementById('tataProprio');
  const selLigne   = document.getElementById('tataLigne');

  selProprio.innerHTML = '<option value="">— Sélectionner un propriétaire —</option>' +
    allProprietaires.map(p =>
      `<option value="${p.id}">${p.username}${p.first_name ? ' (' + p.first_name + ' ' + p.last_name + ')' : ''}</option>`
    ).join('');

  selLigne.innerHTML = '<option value="">— Sélectionner une ligne —</option>' +
    allLignes.map(l =>
      `<option value="${l.id}">Ligne ${l.numero_ligne} — ${l.point_depart} → ${l.point_arrivee}</option>`
    ).join('');
}

document.getElementById('btnNouveauTata').addEventListener('click', () => {
  document.getElementById('modalTataTitle').textContent = 'Nouveau tata';
  document.getElementById('tataId').value   = '';
  document.getElementById('tataImmat').value = '';
  document.getElementById('tataCap').value   = '50';
  document.getElementById('tataStatut').value = 'actif';
  document.getElementById('tataFormError').classList.add('d-none');
  document.getElementById('tataBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Créer le tata';
  document.getElementById('tataId').disabled = false;
  document.getElementById('tataIdHint').textContent = '';
  document.getElementById('btnSauvegarderTata').dataset.mode = 'create';
  delete document.getElementById('btnSauvegarderTata').dataset.tataId;
  peuplerSelectsProprioBetLigne();
  new bootstrap.Modal(document.getElementById('modalTata')).show();
});

function ouvrirModifierTata(tataId) {
  const t = allGestionTatas.find(x => x.tata_id === tataId);
  if (!t) return;
  document.getElementById('modalTataTitle').textContent = 'Modifier le tata';
  document.getElementById('tataId').value    = t.tata_id;
  document.getElementById('tataImmat').value  = t.immatriculation;
  document.getElementById('tataCap').value    = t.capacite_max;
  document.getElementById('tataStatut').value = t.statut_tata;
  document.getElementById('tataFormError').classList.add('d-none');
  document.getElementById('tataBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Enregistrer';
  document.getElementById('tataId').disabled = true;
  document.getElementById('tataIdHint').textContent = 'L\'identifiant ne peut pas être modifié.';
  const btn = document.getElementById('btnSauvegarderTata');
  btn.dataset.mode   = 'edit';
  btn.dataset.tataId = tataId;
  peuplerSelectsProprioBetLigne();
  setTimeout(() => {
    if (t.proprietaire) document.getElementById('tataProprio').value = t.proprietaire;
    if (t.ligne)        document.getElementById('tataLigne').value   = t.ligne;
  }, 50);
  new bootstrap.Modal(document.getElementById('modalTata')).show();
}

document.getElementById('btnSauvegarderTata').addEventListener('click', async function () {
  const errEl  = document.getElementById('tataFormError');
  const id     = document.getElementById('tataId').value.trim();
  const immat  = document.getElementById('tataImmat').value.trim();
  const cap    = parseInt(document.getElementById('tataCap').value);
  const statut = document.getElementById('tataStatut').value;
  const proprio = document.getElementById('tataProprio').value;
  const ligne  = document.getElementById('tataLigne').value;

  if (!immat || !cap || !proprio || !ligne) {
    errEl.textContent = 'Tous les champs obligatoires doivent être remplis.';
    errEl.classList.remove('d-none');
    return;
  }
  if (this.dataset.mode === 'create' && !id) {
    errEl.textContent = 'L\'identifiant du tata est obligatoire.';
    errEl.classList.remove('d-none');
    return;
  }
  errEl.classList.add('d-none');

  document.getElementById('tataBtnText').classList.add('d-none');
  document.getElementById('tataBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const mode   = this.dataset.mode;
    const oldId  = this.dataset.tataId;
    const payload = {
      immatriculation: immat,
      capacite_max: cap,
      statut_tata: statut,
      proprietaire: parseInt(proprio),
      ligne: parseInt(ligne),
    };
    if (mode === 'create') payload.tata_id = id;

    const url  = mode === 'edit' ? `${API}/gestion-tatas/${oldId}/` : `${API}/gestion-tatas/`;
    const meth = mode === 'edit' ? 'PATCH' : 'POST';

    const resp = await apiFetch(url, { method: meth, body: JSON.stringify(payload) });
    if (resp && resp.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalTata')).hide();
      loadGestionFlotte();
      loadStats();
    } else {
      const err = await resp.json();
      const msg = Object.entries(err).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ');
      errEl.textContent = msg;
      errEl.classList.remove('d-none');
    }
  } finally {
    document.getElementById('tataBtnText').classList.remove('d-none');
    document.getElementById('tataBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

// ════════════════════════════════════════════════════
// HISTORIQUE
// ════════════════════════════════════════════════════
function initHistoriqueSection() {
  if (allGestionTatas.length === 0) {
    apiFetch(`${API}/gestion-tatas/`)
      .then(r => (r && r.ok) ? r.json() : [])
      .then(data => {
        allGestionTatas = Array.isArray(data) ? data : [];
        peuplerSelectHistoTatas();
      });
  } else {
    peuplerSelectHistoTatas();
  }

  if (!histoMap) {
    histoMap = new mapboxgl.Map({
      container: 'historique-map',
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [-17.4441, 14.6937],
      zoom: 12,
    });
    histoMap.addControl(new mapboxgl.NavigationControl(), 'top-right');
  }
}

function peuplerSelectHistoTatas() {
  const sel = document.getElementById('filtreHistoTata');
  const current = sel.value;
  sel.innerHTML = '<option value="">— Sélectionner un tata —</option>' +
    allGestionTatas.map(t => `<option value="${t.tata_id}">${t.tata_id} — ${t.immatriculation}</option>`).join('');
  if (current) sel.value = current;
}

document.getElementById('btnChargerHistorique').addEventListener('click', loadHistorique);

async function loadHistorique() {
  const tataId  = document.getElementById('filtreHistoTata').value;
  const debut   = document.getElementById('filtreHistoDebut').value;
  const fin     = document.getElementById('filtreHistoFin').value;

  if (!tataId) {
    document.getElementById('historiqueContainer').innerHTML =
      '<div class="sa-empty"><i class="bi bi-exclamation-circle text-warning fs-2 mb-2 d-block"></i>Veuillez sélectionner un tata.</div>';
    return;
  }

  document.getElementById('historiqueContainer').innerHTML =
    '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';

  let url = `${API}/historique/?tata_id=${tataId}`;
  if (debut) url += `&date_debut=${debut}`;
  if (fin)   url += `&date_fin=${fin}`;

  const resp = await apiFetch(url);
  if (!resp || !resp.ok) {
    document.getElementById('historiqueContainer').innerHTML =
      '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Erreur lors du chargement de l\'historique.</div>';
    return;
  }
  const data = await resp.json();
  if (!Array.isArray(data)) {
    document.getElementById('historiqueContainer').innerHTML =
      '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Réponse inattendue du serveur.</div>';
    return;
  }

  document.getElementById('histoCount').textContent = data.length + ' entrée(s)';

  afficherTrajetHistorique(data);

  if (!data.length) {
    document.getElementById('historiqueContainer').innerHTML =
      '<div class="sa-empty"><i class="bi bi-clock fs-2 mb-2 d-block"></i>Aucune donnée pour cette période.</div>';
    return;
  }

  document.getElementById('historiqueContainer').innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>Date</th><th>Statut</th><th>Passagers</th><th>Taux</th><th>Vitesse</th><th>Position</th><th>Envoi</th></tr>
      </thead>
      <tbody>
        ${data.map(d => {
          const tata = allGestionTatas.find(t => t.tata_id === tataId);
          const cap  = tata?.capacite_max || 50;
          const taux = Math.round((d.passagers_bord / cap) * 100);
          return `<tr>
            <td class="text-muted" style="font-size:.8rem;">
              ${new Date(d.created_at).toLocaleString('fr-FR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})}
            </td>
            <td><span class="badge-statut ${d.statut_bord}">${d.statut_bord}</span></td>
            <td>${d.passagers_bord}</td>
            <td>
              <div style="display:flex;align-items:center;gap:.4rem;">
                <div class="prog-bar"><div class="prog-bar-fill" style="width:${Math.min(taux,100)}%;background:${taux>100?'#dc3545':taux>80?'#fd7e14':taux>50?'#ffc107':'#198754'};"></div></div>
                <span style="font-size:.78rem;">${taux}%</span>
              </div>
            </td>
            <td class="text-muted" style="font-size:.85rem;">${d.vitesse.toFixed(1)} km/h</td>
            <td class="text-muted" style="font-size:.78rem;">${d.latitude.toFixed(5)}, ${d.longitude.toFixed(5)}</td>
            <td>
              <span class="badge-statut ${d.statut_envoi === 'temps_reel' ? 'actif' : 'inactif'}" style="font-size:.7rem;">
                ${d.statut_envoi === 'temps_reel' ? 'Temps réel' : 'Différé'}
              </span>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

function afficherTrajetHistorique(donnees) {
  if (!histoMap) return;

  ['route-line', 'route-points'].forEach(id => {
    if (histoMap.getLayer(id)) histoMap.removeLayer(id);
    if (histoMap.getSource(id)) histoMap.removeSource(id);
  });

  if (!donnees.length) return;

  const coords = donnees.map(d => [d.longitude, d.latitude]);

  const waitForLoad = (cb) => {
    if (histoMap.isStyleLoaded()) cb();
    else histoMap.once('load', cb);
  };

  waitForLoad(() => {
    histoMap.addSource('route-line', {
      type: 'geojson',
      data: { type: 'Feature', geometry: { type: 'LineString', coordinates: coords } }
    });
    histoMap.addLayer({
      id: 'route-line',
      type: 'line',
      source: 'route-line',
      paint: { 'line-color': '#0d6efd', 'line-width': 3, 'line-opacity': .85 }
    });

    histoMap.addSource('route-points', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: donnees.map((d, i) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [d.longitude, d.latitude] },
          properties: {
            statut: d.statut_bord,
            color: d.statut_bord === 'surcharge' ? '#dc3545' : d.statut_bord === 'plein' ? '#fd7e14' : d.statut_bord === 'moyen' ? '#ffc107' : '#198754',
            index: i
          }
        }))
      }
    });
    histoMap.addLayer({
      id: 'route-points',
      type: 'circle',
      source: 'route-points',
      paint: {
        'circle-radius': 5,
        'circle-color': ['get', 'color'],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#fff'
      }
    });

    const bounds = coords.reduce(
      (b, c) => b.extend(c),
      new mapboxgl.LngLatBounds(coords[0], coords[0])
    );
    histoMap.fitBounds(bounds, { padding: 40, maxZoom: 15 });
  });
}

document.getElementById('btnExportCSV').addEventListener('click', async () => {
  const tataId = document.getElementById('filtreHistoTata').value;
  if (!tataId) { alert('Sélectionnez d\'abord un tata.'); return; }
  const debut = document.getElementById('filtreHistoDebut').value;
  const fin   = document.getElementById('filtreHistoFin').value;
  let url = `${API}/export/?tata_id=${tataId}`;
  if (debut) url += `&date_debut=${debut}`;
  if (fin)   url += `&date_fin=${fin}`;

  const resp = await apiFetch(url);
  if (resp && resp.ok) {
    const blob = await resp.blob();
    const a    = document.createElement('a');
    a.href     = URL.createObjectURL(blob);
    a.download = `historique_${tataId}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
});

// ════════════════════════════════════════════════════
// SUPPRESSION UNIVERSELLE
// ════════════════════════════════════════════════════
let deleteAction = null;

function confirmerSupprimer(type, id, nom) {
  const configs = {
    proprio: {
      titre: 'Supprimer le propriétaire',
      msg:   `Êtes-vous sûr de vouloir supprimer le propriétaire "${nom}" ?`,
      url:   `${API}/proprietaires/${id}/`,
      reload: () => loadProprietaires(),
    },
    tata: {
      titre: 'Supprimer le tata',
      msg:   `Êtes-vous sûr de vouloir supprimer le tata "${nom}" ? Toutes ses données seront perdues.`,
      url:   `${API}/gestion-tatas/${id}/`,
      reload: () => { loadGestionFlotte(); loadStats(); },
    },
  };
  const cfg = configs[type];
  if (!cfg) return;
  document.getElementById('deleteTitle').textContent   = cfg.titre;
  document.getElementById('deleteMessage').textContent = cfg.msg;
  deleteAction = cfg;
  new bootstrap.Modal(document.getElementById('modalDelete')).show();
}

document.getElementById('btnConfirmDelete').addEventListener('click', async function () {
  if (!deleteAction) return;
  document.getElementById('deleteBtnText').classList.add('d-none');
  document.getElementById('deleteBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const resp = await apiFetch(deleteAction.url, { method: 'DELETE' });
    if (resp && (resp.ok || resp.status === 204)) {
      bootstrap.Modal.getInstance(document.getElementById('modalDelete')).hide();
      deleteAction.reload();
      deleteAction = null;
    }
  } finally {
    document.getElementById('deleteBtnText').classList.remove('d-none');
    document.getElementById('deleteBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

// ════════════════════════════════════════════════════
// DÉCONNEXION
// ════════════════════════════════════════════════════
document.getElementById('logoutBtn').addEventListener('click', e => {
  e.preventDefault();
  sessionStorage.clear();
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user_role');
  window.location.href = '/login/';
});

// ════════════════════════════════════════════════════
// INIT
// ════════════════════════════════════════════════════
loadProfil();
loadStats();
loadChart();
initMiniMap();

setInterval(() => { loadStats(); updateMiniMap(); }, 30000);

// ════════════════════════════════════════════════════
// MENU MOBILE (hamburger / drawer)
// ════════════════════════════════════════════════════
(function () {
  const sidebar  = document.querySelector('.sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const btnOpen  = document.getElementById('btnMenuMobile');
  const btnClose = document.getElementById('btnSidebarClose');
  if (!sidebar || !backdrop || !btnOpen || !btnClose) return;

  function openSidebar() {
    sidebar.classList.add('sidebar-open');
    backdrop.classList.add('active');
    document.body.style.overflow = 'hidden';
  }
  function closeSidebar() {
    sidebar.classList.remove('sidebar-open');
    backdrop.classList.remove('active');
    document.body.style.overflow = '';
  }

  btnOpen.addEventListener('click', openSidebar);
  btnClose.addEventListener('click', closeSidebar);
  backdrop.addEventListener('click', closeSidebar);

  document.querySelectorAll('.sidebar-link').forEach(link => {
    link.addEventListener('click', () => {
      if (window.innerWidth <= 768) closeSidebar();
    });
  });
})();
