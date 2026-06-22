mapboxgl.accessToken = 'VOTRE_TOKEN_MAPBOX_ICI';
const API = '/api';
let accessToken  = sessionStorage.getItem('access_token')  || localStorage.getItem('access_token');
let refreshToken = sessionStorage.getItem('refresh_token') || localStorage.getItem('refresh_token');

// État global
let allGies   = [];
let allAdmins = [];
let miniMap   = null;
let markersMap = {};

// ── Redirection si non connecté ──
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
const sections = ['overview', 'gies', 'admins', 'lignes', 'flotte', 'alertes', 'historique'];

document.querySelectorAll('.sidebar-link[data-section]').forEach(link => {
  link.addEventListener('click', function (e) {
    e.preventDefault();
    const target = this.dataset.section;
    document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
    this.classList.add('active');
    sections.forEach(s => {
      document.getElementById('section-' + s).hidden = (s !== target);
    });
    if (target === 'gies')    loadGIEs();
    if (target === 'admins')  loadAdmins();
    if (target === 'lignes')  loadLignes();
    if (target === 'flotte')     loadFlotte();
    if (target === 'alertes')    loadAlertes();
    if (target === 'historique') initHistoriqueSa();
  });
});

document.getElementById('refreshBtn').addEventListener('click', () => {
  loadStats();
  loadMiniMap();
});

// ════════════════════════════════════════════════════
// CHARGEMENT PROFIL
// ════════════════════════════════════════════════════
async function loadProfil() {
  const resp = await apiFetch(`${API}/me/`);
  if (!resp) return;
  const user = await resp.json();

  if (user.role !== 'super_admin') {
    window.location.href = '/dashboard/';
    return;
  }

  document.getElementById('sidebarUsername').textContent =
    (user.first_name && user.last_name)
      ? user.first_name + ' ' + user.last_name
      : user.username;
  document.getElementById('welcomeTitle').textContent =
    'Bonjour, ' + (user.first_name || user.username);
}

// ════════════════════════════════════════════════════
// STATISTIQUES GLOBALES
// ════════════════════════════════════════════════════
async function loadStats() {
  const resp = await apiFetch(`${API}/stats/`);
  if (!resp) return;
  const d = await resp.json();

  document.getElementById('statGies').textContent   = d.total_gie ?? '—';
  document.getElementById('statTatas').textContent  = d.tatas_actifs ?? '—';
  document.getElementById('statAlertes').textContent = d.alertes_nouvelles ?? '0';
  document.getElementById('statHorsLigne').textContent = d.tatas_hors_ligne ?? '0';

  const nbAlertes = d.alertes_nouvelles ?? 0;
  const badgeAlertes = document.getElementById('badge-alertes');
  badgeAlertes.textContent = nbAlertes;
  badgeAlertes.classList.toggle('d-none', nbAlertes === 0);

  const nbHors = d.tatas_hors_ligne ?? 0;
  const badgeHors = document.getElementById('badge-hors-ligne');
  badgeHors.textContent = nbHors;
  badgeHors.classList.toggle('d-none', nbHors === 0);
}

// ════════════════════════════════════════════════════
// MINI CARTE MAPBOX
// ════════════════════════════════════════════════════
function loadMiniMap() {
  if (!miniMap) {
    miniMap = new mapboxgl.Map({
      container: 'mini-map',
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [-17.4441, 14.6937],
      zoom: 12,
    });
    miniMap.addControl(new mapboxgl.NavigationControl(), 'top-right');
    miniMap.on('load', () => miniMap.resize());
  }

  apiFetch(`${API}/tatas/`)
    .then(r => r ? r.json() : [])
    .then(tatas => {
      Object.values(markersMap).forEach(m => m.remove());
      markersMap = {};

      tatas.forEach(t => {
        if (!t.derniere_donnee) return;
        const { latitude: lat, longitude: lng, statut_bord } = t.derniere_donnee;
        const colors = { surcharge: '#dc3545', plein: '#fd7e14', moyen: '#ffc107', vide: '#198754' };
        const color  = colors[statut_bord] || '#6c757d';

        const el = document.createElement('div');
        el.style.cssText = [
          'width:30px', 'height:30px', 'background:' + color,
          'border-radius:8px', 'border:2px solid rgba(255,255,255,.85)',
          'box-shadow:0 2px 8px rgba(0,0,0,.25)',
          'display:flex', 'align-items:center', 'justify-content:center', 'cursor:pointer'
        ].join(';');
        el.innerHTML = '<i class="bi bi-bus-front-fill" style="color:#fff;font-size:13px;"></i>';

        const popup = new mapboxgl.Popup({ offset: 22 }).setHTML(
          `<div style="font-family:Nunito,sans-serif;min-width:150px;">
            <div style="font-weight:700;font-size:.9rem;">${t.tata_id} — ${t.immatriculation}</div>
            <div style="color:${color};font-size:.8rem;font-weight:600;text-transform:capitalize;">${statut_bord}</div>
            <div style="font-size:.78rem;color:#6c757d;">${t.derniere_donnee.passagers_bord} passagers</div>
          </div>`
        );

        const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat([lng, lat])
          .setPopup(popup)
          .addTo(miniMap);
        markersMap[t.tata_id] = marker;
      });
    });
}

// ════════════════════════════════════════════════════
// GESTION DES GIE
// ════════════════════════════════════════════════════
async function loadGIEs() {
  const [giesResp, adminsResp] = await Promise.all([
    apiFetch(`${API}/gies/`),
    apiFetch(`${API}/admin-gie/`),
  ]);
  if (!giesResp || !adminsResp) return;

  allGies   = await giesResp.json();
  allAdmins = await adminsResp.json();

  const adminById = {};
  allAdmins.forEach(a => { adminById[a.id] = a; });

  const container = document.getElementById('giesContainer');
  if (!allGies.length) {
    container.innerHTML = `
      <div class="sa-empty">
        <i class="bi bi-diagram-3 fs-2 mb-2 d-block"></i>
        Aucun GIE enregistré.<br>
        <button class="btn btn-primary btn-sm mt-3 rounded-pill" onclick="document.getElementById('btnNouveauGIE').click()">
          <i class="bi bi-plus-circle me-1"></i>Créer le premier GIE
        </button>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr>
          <th>#</th><th>Nom du GIE</th><th>Administrateur</th>
          <th>Tatas actifs</th><th>Créé le</th><th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${allGies.map((g, i) => {
          const admin = adminById[g.admin];
          const adminLabel = admin ? admin.username : '<span class="text-danger">— non assigné —</span>';
          return `<tr>
            <td class="text-muted" style="font-size:.8rem;">${i + 1}</td>
            <td>
              <div style="font-weight:700;">${g.nom_gie}</div>
            </td>
            <td>
              <span class="badge bg-light text-dark border" style="font-size:.8rem;">
                <i class="bi bi-person-fill me-1 text-muted"></i>${adminLabel}
              </span>
            </td>
            <td>
              <span class="badge-statut actif">
                <i class="bi bi-bus-front-fill" style="font-size:.65rem;"></i>${g.nb_tatas_actifs ?? 0}
              </span>
            </td>
            <td class="text-muted" style="font-size:.8rem;">
              ${new Date(g.created_at).toLocaleDateString('fr-FR')}
            </td>
            <td>
              <div class="d-flex gap-1">
                <button class="btn btn-sm btn-outline-primary rounded-pill px-2"
                  onclick="ouvrirModifierGIE(${g.id})" title="Modifier">
                  <i class="bi bi-pencil"></i>
                </button>
                <button class="btn btn-sm btn-outline-danger rounded-pill px-2"
                  onclick="confirmerSupprimer('gie', ${g.id}, '${g.nom_gie.replace(/'/g, "\\'")}')" title="Supprimer">
                  <i class="bi bi-trash3"></i>
                </button>
              </div>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

// ── Modal créer GIE ──
document.getElementById('btnNouveauGIE').addEventListener('click', async () => {
  document.getElementById('modalGIETitle').textContent = 'Nouveau GIE';
  document.getElementById('gieNom').value = '';
  document.getElementById('gieFormError').classList.add('d-none');
  document.getElementById('gieBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Créer le GIE';
  document.getElementById('btnSauvegarderGIE').dataset.mode = 'create';
  delete document.getElementById('btnSauvegarderGIE').dataset.gieId;
  await peuplerSelectAdmins();
  new bootstrap.Modal(document.getElementById('modalGIE')).show();
});

async function peuplerSelectAdmins(adminActuel = null) {
  if (!allAdmins.length) {
    const resp = await apiFetch(`${API}/admin-gie/`);
    if (resp) allAdmins = await resp.json();
  }
  if (!allGies.length) {
    const resp = await apiFetch(`${API}/gies/`);
    if (resp) allGies = await resp.json();
  }

  const adminsUsed = new Set(allGies.map(g => g.admin));
  const libres = allAdmins.filter(a => !adminsUsed.has(a.id) || a.id === adminActuel);

  const select = document.getElementById('gieAdmin');
  select.innerHTML = '<option value="">— Sélectionner un admin —</option>' +
    libres.map(a =>
      `<option value="${a.id}" ${a.id === adminActuel ? 'selected' : ''}>
        ${a.username}${a.first_name ? ' (' + a.first_name + ' ' + a.last_name + ')' : ''}
      </option>`
    ).join('');

  if (!libres.length) {
    select.innerHTML = '<option value="" disabled>Aucun admin disponible — créez-en un d\'abord</option>';
  }
}

async function ouvrirModifierGIE(gieId) {
  const gie = allGies.find(g => g.id === gieId);
  if (!gie) return;
  document.getElementById('modalGIETitle').textContent = 'Modifier le GIE';
  document.getElementById('gieNom').value = gie.nom_gie;
  document.getElementById('gieFormError').classList.add('d-none');
  document.getElementById('gieBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Enregistrer';
  const btn = document.getElementById('btnSauvegarderGIE');
  btn.dataset.mode  = 'edit';
  btn.dataset.gieId = gieId;
  await peuplerSelectAdmins(gie.admin);
  new bootstrap.Modal(document.getElementById('modalGIE')).show();
}

document.getElementById('btnSauvegarderGIE').addEventListener('click', async function () {
  const nom   = document.getElementById('gieNom').value.trim();
  const admin = document.getElementById('gieAdmin').value;
  const errEl = document.getElementById('gieFormError');

  if (!nom || !admin) {
    errEl.textContent = 'Le nom et l\'administrateur sont obligatoires.';
    errEl.classList.remove('d-none');
    return;
  }
  errEl.classList.add('d-none');

  document.getElementById('gieBtnText').classList.add('d-none');
  document.getElementById('gieBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const mode  = this.dataset.mode;
    const gieId = this.dataset.gieId;
    const body  = JSON.stringify({ nom_gie: nom, admin: parseInt(admin) });
    const url   = mode === 'edit' ? `${API}/gies/${gieId}/` : `${API}/gies/`;
    const method = mode === 'edit' ? 'PUT' : 'POST';

    const resp = await apiFetch(url, { method, body });
    if (resp && resp.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalGIE')).hide();
      loadGIEs();
      loadStats();
    } else {
      const err = await resp.json();
      errEl.textContent = JSON.stringify(err);
      errEl.classList.remove('d-none');
    }
  } finally {
    document.getElementById('gieBtnText').classList.remove('d-none');
    document.getElementById('gieBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

// ════════════════════════════════════════════════════
// GESTION DES ADMINISTRATEURS GIE
// ════════════════════════════════════════════════════
async function loadAdmins() {
  const resp = await apiFetch(`${API}/admin-gie/`);
  if (!resp) return;
  allAdmins = await resp.json();

  if (!allGies.length) {
    const gResp = await apiFetch(`${API}/gies/`);
    if (gResp) allGies = await gResp.json();
  }
  const gieByAdmin = {};
  allGies.forEach(g => { gieByAdmin[g.admin] = g.nom_gie; });

  const container = document.getElementById('adminsContainer');
  if (!allAdmins.length) {
    container.innerHTML = `
      <div class="sa-empty">
        <i class="bi bi-people fs-2 mb-2 d-block"></i>
        Aucun administrateur GIE.<br>
        <button class="btn btn-primary btn-sm mt-3 rounded-pill"
          onclick="document.getElementById('btnNouvelAdmin').click()">
          <i class="bi bi-plus-circle me-1"></i>Créer le premier admin
        </button>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr>
          <th>#</th><th>Identifiant</th><th>Nom complet</th>
          <th>Email</th><th>GIE assigné</th><th>Créé le</th><th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${allAdmins.map((a, i) => {
          const gieNom = gieByAdmin[a.id];
          return `<tr>
            <td class="text-muted" style="font-size:.8rem;">${i + 1}</td>
            <td style="font-weight:700;">${a.username}</td>
            <td class="text-muted">
              ${a.first_name || a.last_name ? (a.first_name + ' ' + a.last_name).trim() : '—'}
            </td>
            <td class="text-muted" style="font-size:.85rem;">${a.email || '—'}</td>
            <td>
              ${gieNom
                ? `<span class="badge bg-light border text-dark" style="font-size:.78rem;">
                     <i class="bi bi-diagram-3 me-1 text-primary"></i>${gieNom}
                   </span>`
                : '<span class="text-muted" style="font-size:.8rem;">Non assigné</span>'
              }
            </td>
            <td class="text-muted" style="font-size:.8rem;">
              ${new Date(a.created_at).toLocaleDateString('fr-FR')}
            </td>
            <td>
              <div class="d-flex gap-1">
                <button class="btn btn-sm btn-outline-primary rounded-pill px-2"
                  onclick="ouvrirModifierAdmin(${a.id})" title="Modifier">
                  <i class="bi bi-pencil"></i>
                </button>
                <button class="btn btn-sm btn-outline-danger rounded-pill px-2"
                  onclick="confirmerSupprimer('admin', ${a.id}, '${a.username.replace(/'/g, "\\'")}')"
                  title="Supprimer">
                  <i class="bi bi-trash3"></i>
                </button>
              </div>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

// ── Modal créer AdminGIE ──
document.getElementById('btnNouvelAdmin').addEventListener('click', () => {
  document.getElementById('modalAdminTitle').textContent = 'Nouvel administrateur GIE';
  ['adminFirstName','adminLastName','adminUsername','adminEmail','adminPassword'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('adminPassword').required = true;
  document.getElementById('adminPasswordLabel').innerHTML = 'Mot de passe <span class="text-danger">*</span>';
  document.getElementById('adminPasswordHint').textContent = '';
  document.getElementById('adminFormError').classList.add('d-none');
  document.getElementById('adminBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Créer l\'administrateur';
  document.getElementById('btnSauvegarderAdmin').dataset.mode = 'create';
  new bootstrap.Modal(document.getElementById('modalAdmin')).show();
});

function ouvrirModifierAdmin(adminId) {
  const admin = allAdmins.find(a => a.id === adminId);
  if (!admin) return;
  document.getElementById('modalAdminTitle').textContent = 'Modifier l\'administrateur';
  document.getElementById('adminFirstName').value = admin.first_name || '';
  document.getElementById('adminLastName').value  = admin.last_name  || '';
  document.getElementById('adminUsername').value  = admin.username;
  document.getElementById('adminEmail').value     = admin.email || '';
  document.getElementById('adminPassword').value  = '';
  document.getElementById('adminPassword').required = false;
  document.getElementById('adminPasswordLabel').innerHTML =
    'Mot de passe <small class="text-muted">(laisser vide pour ne pas changer)</small>';
  document.getElementById('adminPasswordHint').textContent = '';
  document.getElementById('adminFormError').classList.add('d-none');
  document.getElementById('adminBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Enregistrer';
  const btn = document.getElementById('btnSauvegarderAdmin');
  btn.dataset.mode    = 'edit';
  btn.dataset.adminId = adminId;
  new bootstrap.Modal(document.getElementById('modalAdmin')).show();
}

document.getElementById('btnSauvegarderAdmin').addEventListener('click', async function () {
  const errEl    = document.getElementById('adminFormError');
  const username = document.getElementById('adminUsername').value.trim();
  const password = document.getElementById('adminPassword').value;
  const email    = document.getElementById('adminEmail').value.trim();
  const first    = document.getElementById('adminFirstName').value.trim();
  const last     = document.getElementById('adminLastName').value.trim();
  const mode     = this.dataset.mode;
  const adminId  = this.dataset.adminId;

  if (!username) {
    errEl.textContent = 'L\'identifiant est obligatoire.';
    errEl.classList.remove('d-none');
    return;
  }
  if (mode === 'create' && !password) {
    errEl.textContent = 'Le mot de passe est obligatoire à la création.';
    errEl.classList.remove('d-none');
    return;
  }
  errEl.classList.add('d-none');

  document.getElementById('adminBtnText').classList.add('d-none');
  document.getElementById('adminBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const payload = { username, email, first_name: first, last_name: last };
    if (password) payload.password = password;
    const url    = mode === 'edit' ? `${API}/admin-gie/${adminId}/` : `${API}/admin-gie/`;
    const method = mode === 'edit' ? 'PATCH' : 'POST';
    const resp = await apiFetch(url, { method, body: JSON.stringify(payload) });
    if (resp && resp.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalAdmin')).hide();
      loadAdmins();
    } else {
      const err = await resp.json();
      const msg = Object.entries(err).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ');
      errEl.textContent = msg;
      errEl.classList.remove('d-none');
    }
  } finally {
    document.getElementById('adminBtnText').classList.remove('d-none');
    document.getElementById('adminBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

// ════════════════════════════════════════════════════
// GESTION DES LIGNES
// ════════════════════════════════════════════════════
let allLignes = [];

async function loadLignes() {
  const resp = await apiFetch(`${API}/gestion-lignes/`);
  if (!resp) return;
  allLignes = await resp.json();

  const container = document.getElementById('lignesContainer');
  if (!allLignes.length) {
    container.innerHTML = `
      <div class="sa-empty">
        <i class="bi bi-sign-turn-right fs-2 mb-2 d-block"></i>
        Aucune ligne enregistrée.<br>
        <button class="btn btn-primary btn-sm mt-3 rounded-pill" onclick="document.getElementById('btnNouvelleLigne').click()">
          <i class="bi bi-plus-circle me-1"></i>Créer la première ligne
        </button>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr>
          <th>ID</th><th>N° Ligne</th><th>Départ</th><th>Arrivée</th>
          <th>Arrêts</th><th>Créée le</th><th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${allLignes.map(l => `<tr>
          <td class="text-muted" style="font-size:.8rem;font-family:monospace;">${l.id}</td>
          <td>
            <span style="font-weight:800;font-size:1rem;color:#6f42c1;">L${l.numero_ligne}</span>
          </td>
          <td style="font-weight:600;">${l.point_depart}</td>
          <td style="font-weight:600;">${l.point_arrivee}</td>
          <td>
            <span class="badge bg-light border text-dark" style="font-size:.78rem;">
              <i class="bi bi-geo-alt me-1 text-muted"></i>${l.arrets ? l.arrets.length : 0} arrêt(s)
            </span>
          </td>
          <td class="text-muted" style="font-size:.8rem;">
            ${new Date(l.created_at).toLocaleDateString('fr-FR')}
          </td>
          <td>
            <div class="d-flex gap-1">
              <button class="btn btn-sm btn-outline-success rounded-pill px-2"
                onclick="ouvrirGestionArrets(${l.id}, ${l.numero_ligne})" title="Gérer les arrêts">
                <i class="bi bi-pin-map"></i>
              </button>
              <button class="btn btn-sm btn-outline-primary rounded-pill px-2"
                onclick="ouvrirModifierLigne(${l.id})" title="Modifier">
                <i class="bi bi-pencil"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger rounded-pill px-2"
                onclick="confirmerSupprimerLigne(${l.id}, 'L${l.numero_ligne} — ${(l.point_depart + ' → ' + l.point_arrivee).replace(/'/g, "\\'")}')" title="Supprimer">
                <i class="bi bi-trash3"></i>
              </button>
            </div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

document.getElementById('btnNouvelleLigne').addEventListener('click', () => {
  document.getElementById('modalLigneTitle').textContent = 'Nouvelle ligne';
  document.getElementById('ligneNumero').value = '';
  document.getElementById('ligneDepart').value = '';
  document.getElementById('ligneArrivee').value = '';
  document.getElementById('ligneFormError').classList.add('d-none');
  document.getElementById('ligneBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Créer la ligne';
  const btn = document.getElementById('btnSauvegarderLigne');
  btn.dataset.mode = 'create';
  delete btn.dataset.ligneId;
  new bootstrap.Modal(document.getElementById('modalLigne')).show();
});

function ouvrirModifierLigne(ligneId) {
  const ligne = allLignes.find(l => l.id === ligneId);
  if (!ligne) return;
  document.getElementById('modalLigneTitle').textContent = 'Modifier la ligne';
  document.getElementById('ligneNumero').value = ligne.numero_ligne;
  document.getElementById('ligneDepart').value = ligne.point_depart;
  document.getElementById('ligneArrivee').value = ligne.point_arrivee;
  document.getElementById('ligneFormError').classList.add('d-none');
  document.getElementById('ligneBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Enregistrer';
  const btn = document.getElementById('btnSauvegarderLigne');
  btn.dataset.mode = 'edit';
  btn.dataset.ligneId = ligneId;
  new bootstrap.Modal(document.getElementById('modalLigne')).show();
}

document.getElementById('btnSauvegarderLigne').addEventListener('click', async function () {
  const errEl   = document.getElementById('ligneFormError');
  const numero  = document.getElementById('ligneNumero').value.trim();
  const depart  = document.getElementById('ligneDepart').value.trim();
  const arrivee = document.getElementById('ligneArrivee').value.trim();

  if (!numero || !depart || !arrivee) {
    errEl.textContent = 'Tous les champs sont obligatoires.';
    errEl.classList.remove('d-none');
    return;
  }
  errEl.classList.add('d-none');

  document.getElementById('ligneBtnText').classList.add('d-none');
  document.getElementById('ligneBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const mode    = this.dataset.mode;
    const ligneId = this.dataset.ligneId;
    const body    = JSON.stringify({ numero_ligne: parseInt(numero), point_depart: depart, point_arrivee: arrivee });
    const url     = mode === 'edit' ? `${API}/gestion-lignes/${ligneId}/` : `${API}/gestion-lignes/`;
    const method  = mode === 'edit' ? 'PUT' : 'POST';

    const resp = await apiFetch(url, { method, body });
    if (resp && resp.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalLigne')).hide();
      loadLignes();
    } else {
      const err = await resp.json();
      errEl.textContent = JSON.stringify(err);
      errEl.classList.remove('d-none');
    }
  } finally {
    document.getElementById('ligneBtnText').classList.remove('d-none');
    document.getElementById('ligneBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

// ════════════════════════════════════════════════════
// GESTION DES ARRÊTS D'UNE LIGNE
// ════════════════════════════════════════════════════
let arretLigneEnCours   = null;
let arretEnCoursEdition = null;  // null = création, id = édition en cours

async function ouvrirGestionArrets(ligneId, ligneNumero) {
  arretLigneEnCours = ligneId;
  const ligne = allLignes.find(l => l.id === ligneId);
  const titre = ligne
    ? `Arrêts — L${ligne.numero_ligne} (${ligne.point_depart} → ${ligne.point_arrivee})`
    : `Arrêts — Ligne ${ligneNumero}`;
  document.getElementById('modalArretsTitle').textContent = titre;
  reinitialiserFormulaireArret();
  new bootstrap.Modal(document.getElementById('modalArrets')).show();
  await refreshArretsListe();
}

document.getElementById('modalArrets').addEventListener('hidden.bs.modal', reinitialiserFormulaireArret);
document.getElementById('modalEditArret').addEventListener('hidden.bs.modal', () => { arretEnCoursEdition = null; });

async function refreshArretsListe() {
  const container = document.getElementById('arretsListeContainer');
  container.innerHTML = `<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>`;
  const resp = await apiFetch(`${API}/gestion-arrets/?ligne=${arretLigneEnCours}`);
  if (!resp) return;
  const arrets = await resp.json();

  if (!arrets.length) {
    container.innerHTML = `
      <div class="sa-empty">
        <i class="bi bi-pin-map fs-2 mb-2 d-block"></i>
        Aucun arrêt défini pour cette ligne.<br>
        <small class="text-muted">Utilisez le formulaire ci-dessus pour en ajouter.</small>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>#</th><th>Nom de l'arrêt</th><th>Latitude</th><th>Longitude</th><th>Actions</th></tr>
      </thead>
      <tbody>
        ${arrets.map((a, i) => `<tr>
          <td class="text-muted" style="font-size:.8rem;">${i + 1}</td>
          <td style="font-weight:600;">${a.nom_arret}</td>
          <td class="text-muted" style="font-family:monospace;font-size:.82rem;">${a.latitude}</td>
          <td class="text-muted" style="font-family:monospace;font-size:.82rem;">${a.longitude}</td>
          <td>
            <div class="d-flex gap-1">
              <button class="btn btn-sm btn-outline-primary rounded-pill px-2"
                onclick="ouvrirModifierArret(${a.id}, '${a.nom_arret.replace(/'/g, "\\'")}', ${a.latitude}, ${a.longitude})"
                title="Modifier cet arrêt">
                <i class="bi bi-pencil"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger rounded-pill px-2"
                onclick="supprimerArret(${a.id}, '${a.nom_arret.replace(/'/g, "\\'")}')"
                title="Supprimer cet arrêt">
                <i class="bi bi-trash3"></i>
              </button>
            </div>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

function ouvrirModifierArret(id, nom, lat, lng) {
  arretEnCoursEdition = id;
  document.getElementById('editArretNom').value = nom;
  document.getElementById('editArretLat').value = lat;
  document.getElementById('editArretLng').value = lng;
  document.getElementById('editArretError').classList.add('d-none');
  document.getElementById('editArretBtnText').innerHTML = '<i class="bi bi-check-circle me-1"></i>Enregistrer';
  document.getElementById('editArretBtnSpinner').classList.add('d-none');
  document.getElementById('btnSauvegarderEditArret').disabled = false;
  new bootstrap.Modal(document.getElementById('modalEditArret')).show();
}

function reinitialiserFormulaireArret() {
  arretEnCoursEdition = null;
  document.getElementById('arretNom').value = '';
  document.getElementById('arretLat').value = '';
  document.getElementById('arretLng').value = '';
  document.getElementById('arretBtnText').innerHTML = '<i class="bi bi-plus-circle me-1"></i>Ajouter';
  document.getElementById('btnAnnulerEditArret').classList.add('d-none');
  document.getElementById('arretFormError').classList.add('d-none');
}

document.getElementById('btnAnnulerEditArret').addEventListener('click', reinitialiserFormulaireArret);

document.getElementById('btnSauvegarderEditArret').addEventListener('click', async function () {
  const errEl = document.getElementById('editArretError');
  const nom   = document.getElementById('editArretNom').value.trim();
  const lat   = parseFloat(document.getElementById('editArretLat').value);
  const lng   = parseFloat(document.getElementById('editArretLng').value);

  errEl.classList.add('d-none');
  if (!nom || isNaN(lat) || isNaN(lng)) {
    errEl.textContent = 'Tous les champs sont requis.';
    errEl.classList.remove('d-none');
    return;
  }

  document.getElementById('editArretBtnText').classList.add('d-none');
  document.getElementById('editArretBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const resp = await apiFetch(`${API}/gestion-arrets/${arretEnCoursEdition}/`, {
      method: 'PATCH',
      body: JSON.stringify({ nom_arret: nom, latitude: lat, longitude: lng }),
    });
    if (resp && resp.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalEditArret')).hide();
      arretEnCoursEdition = null;
      await refreshArretsListe();
      allLignes = [];
      loadLignes();
    } else {
      const data = resp ? await resp.json() : {};
      errEl.textContent = data.detail || JSON.stringify(data) || 'Erreur lors de la modification.';
      errEl.classList.remove('d-none');
    }
  } finally {
    document.getElementById('editArretBtnText').classList.remove('d-none');
    document.getElementById('editArretBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

document.getElementById('btnAjouterArret').addEventListener('click', async function () {
  const errEl = document.getElementById('arretFormError');
  const nom   = document.getElementById('arretNom').value.trim();
  const lat   = parseFloat(document.getElementById('arretLat').value);
  const lng   = parseFloat(document.getElementById('arretLng').value);

  if (!nom || isNaN(lat) || isNaN(lng)) {
    errEl.textContent = 'Tous les champs sont obligatoires.';
    errEl.classList.remove('d-none');
    return;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    errEl.textContent = 'Coordonnées GPS invalides.';
    errEl.classList.remove('d-none');
    return;
  }
  errEl.classList.add('d-none');

  document.getElementById('arretBtnText').classList.add('d-none');
  document.getElementById('arretBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const resp = await apiFetch(`${API}/gestion-arrets/`, {
      method: 'POST',
      body: JSON.stringify({ nom_arret: nom, latitude: lat, longitude: lng, ligne: arretLigneEnCours }),
    });
    if (resp && resp.ok) {
      reinitialiserFormulaireArret();
      await refreshArretsListe();
      allLignes = [];
      loadLignes();
    } else {
      const err = await resp.json();
      errEl.textContent = JSON.stringify(err);
      errEl.classList.remove('d-none');
    }
  } finally {
    document.getElementById('arretBtnText').classList.remove('d-none');
    document.getElementById('arretBtnSpinner').classList.add('d-none');
    this.disabled = false;
  }
});

async function supprimerArret(id, nom) {
  if (!confirm(`Supprimer l'arrêt "${nom}" ?`)) return;
  const resp = await apiFetch(`${API}/gestion-arrets/${id}/`, { method: 'DELETE' });
  if (resp && (resp.ok || resp.status === 204)) {
    await refreshArretsListe();
    allLignes = [];
    loadLignes();
  }
}

function confirmerSupprimerLigne(id, nom) {
  document.getElementById('deleteTitle').textContent   = 'Supprimer la ligne';
  document.getElementById('deleteMessage').textContent = `Êtes-vous sûr de vouloir supprimer la ligne "${nom}" ?`;
  deleteAction = {
    apiUrl: `${API}/gestion-lignes/${id}/`,
    reload: () => loadLignes(),
  };
  new bootstrap.Modal(document.getElementById('modalDelete')).show();
}

// ════════════════════════════════════════════════════
// FLOTTE GLOBALE
// ════════════════════════════════════════════════════
let tatasData = [];

async function loadFlotte() {
  const resp = await apiFetch(`${API}/tatas/`);
  if (!resp.ok) return;
  tatasData = await resp.json();

  if (!allGies.length) {
    const gResp = await apiFetch(`${API}/gies/`);
    if (gResp) allGies = await gResp.json();
  }
  const select = document.getElementById('filtreGieFlotte');
  if (select.options.length === 1) {
    allGies.forEach(g => {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.nom_gie;
      select.appendChild(opt);
    });
  }

  afficherFlotte();
}

function afficherFlotte() {
  const filtreGie    = document.getElementById('filtreGieFlotte').value;
  const filtreStatut = document.getElementById('filtreStatutFlotte').value;

  let data = tatasData;
  if (filtreGie)    data = data.filter(t => String(t.gie_id) === filtreGie);
  if (filtreStatut) data = data.filter(t => t.derniere_donnee?.statut_bord === filtreStatut);

  const container = document.getElementById('flotteContainer');
  if (!data.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-bus-front fs-2 mb-2 d-block"></i>Aucun tata actif.</div>';
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr>
          <th>Tata ID</th><th>Immatriculation</th><th>Statut</th>
          <th>Passagers</th><th>Vitesse</th><th>Dernière transmission</th>
        </tr>
      </thead>
      <tbody>
        ${data.map(t => {
          const d = t.derniere_donnee;
          const statut = d?.statut_bord || 'inconnu';
          const taux   = d ? Math.round((d.passagers_bord / t.capacite_max) * 100) : 0;
          return `<tr>
            <td style="font-weight:700; font-family:monospace;">${t.tata_id}</td>
            <td>${t.immatriculation}</td>
            <td>
              <span class="badge-statut ${statut}">${statut}</span>
            </td>
            <td>
              ${d ? `<div style="display:flex;align-items:center;gap:.5rem;">
                <div style="width:60px;height:6px;background:#e9ecef;border-radius:99px;overflow:hidden;">
                  <div style="width:${Math.min(taux,100)}%;height:100%;background:${taux>100?'#dc3545':taux>90?'#fd7e14':taux>60?'#ffc107':'#198754'};border-radius:99px;"></div>
                </div>
                <span style="font-size:.8rem;color:#495057;">${d.passagers_bord}/${t.capacite_max}</span>
              </div>` : '<span class="text-muted">—</span>'}
            </td>
            <td class="text-muted" style="font-size:.85rem;">
              ${d ? d.vitesse.toFixed(1) + ' km/h' : '—'}
            </td>
            <td class="text-muted" style="font-size:.8rem;">
              ${d ? new Date(d.created_at).toLocaleString('fr-FR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : 'Aucune donnée'}
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

document.getElementById('filtreGieFlotte').addEventListener('change', afficherFlotte);
document.getElementById('filtreStatutFlotte').addEventListener('change', afficherFlotte);
document.getElementById('btnResetFlotte').addEventListener('click', () => {
  document.getElementById('filtreGieFlotte').value = '';
  document.getElementById('filtreStatutFlotte').value = '';
  afficherFlotte();
});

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

  const resp = await apiFetch(url);
  if (!resp) return;
  const data = await resp.json();

  const nbEl = document.getElementById('alertesCount');
  nbEl.textContent = data.length;
  nbEl.classList.toggle('d-none', data.length === 0);

  const container = document.getElementById('alertesContainer');
  if (!data.length) {
    container.innerHTML = `
      <div class="sa-empty">
        <i class="bi bi-check-circle text-success fs-2 mb-2 d-block"></i>
        Aucune alerte pour ce filtre.
      </div>`;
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
                  onclick="traiterAlerte(${a.id}, this)" title="Marquer traitée">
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

async function traiterAlerte(id, btn) {
  btn.disabled = true;
  const resp = await apiFetch(`${API}/alertes/${id}/traiter/`, { method: 'PATCH' });
  if (resp && resp.ok) { loadAlertes(); loadStats(); }
  else btn.disabled = false;
}

// ════════════════════════════════════════════════════
// HISTORIQUE
// ════════════════════════════════════════════════════
let histoSaTatas = [];
let histoSaInitDone = false;

async function initHistoriqueSa() {
  if (!histoSaInitDone) {
    histoSaInitDone = true;

    if (!allGies.length) {
      const gResp = await apiFetch(`${API}/gies/`);
      if (gResp && gResp.ok) allGies = await gResp.json();
    }
    const gieSelect = document.getElementById('histoSaGie');
    if (gieSelect.options.length === 1) {
      allGies.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g.id; opt.textContent = g.nom_gie;
        gieSelect.appendChild(opt);
      });
    }

    const tResp = await fetch(`${API}/tatas/`);
    if (tResp.ok) histoSaTatas = await tResp.json();
    peuplerSelectHistoSa();
  }
}

function peuplerSelectHistoSa() {
  const gieId = document.getElementById('histoSaGie').value;
  const sel   = document.getElementById('histoSaTata');
  const curr  = sel.value;
  let tatas   = histoSaTatas;
  if (gieId) tatas = tatas.filter(t => String(t.gie_id) === gieId);
  sel.innerHTML = '<option value="">— Sélectionner un tata —</option>' +
    tatas.map(t => `<option value="${t.tata_id}">${t.tata_id} — ${t.immatriculation}</option>`).join('');
  if (curr) sel.value = curr;
}

document.getElementById('histoSaGie').addEventListener('change', peuplerSelectHistoSa);

document.getElementById('btnChargerHistoSa').addEventListener('click', loadHistoriqueSa);

async function loadHistoriqueSa() {
  const tataId    = document.getElementById('histoSaTata').value;
  const debut     = document.getElementById('histoSaDebut').value;
  const fin       = document.getElementById('histoSaFin').value;
  const container = document.getElementById('histoSaContainer');
  const countBadge = document.getElementById('histoSaCount');

  if (!tataId) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle text-warning fs-2 mb-2 d-block"></i>Veuillez sélectionner un tata.</div>';
    return;
  }

  container.innerHTML = '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';

  let url = `${API}/historique/?tata_id=${tataId}`;
  if (debut) url += `&date_debut=${debut}`;
  if (fin)   url += `&date_fin=${fin}`;

  const resp = await apiFetch(url);
  if (!resp || !resp.ok) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Erreur lors du chargement de l\'historique.</div>';
    return;
  }
  const data = await resp.json();
  if (!Array.isArray(data)) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Réponse inattendue du serveur.</div>';
    return;
  }

  countBadge.textContent = data.length + ' entrée(s)';
  countBadge.classList.toggle('d-none', !data.length);

  if (!data.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-clock fs-2 mb-2 d-block"></i>Aucune donnée pour cette période.</div>';
    return;
  }

  const tata = histoSaTatas.find(t => t.tata_id === tataId);
  const cap  = tata?.capacite_max || 50;

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr>
          <th>Date</th><th>Statut</th><th>Passagers</th><th>Taux</th>
          <th>Vitesse</th><th>Position</th><th>Envoi</th>
        </tr>
      </thead>
      <tbody>
        ${data.map(d => {
          const taux = Math.round((d.passagers_bord / cap) * 100);
          return `<tr>
            <td class="text-muted" style="font-size:.8rem;">
              ${new Date(d.created_at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})}
            </td>
            <td><span class="badge-statut ${d.statut_bord}">${d.statut_bord}</span></td>
            <td>${d.passagers_bord}</td>
            <td>
              <div style="display:flex;align-items:center;gap:.4rem;">
                <div style="width:60px;height:6px;background:#e9ecef;border-radius:99px;overflow:hidden;">
                  <div style="width:${Math.min(taux,100)}%;height:100%;background:${taux>100?'#dc3545':taux>80?'#fd7e14':taux>50?'#ffc107':'#198754'};border-radius:99px;"></div>
                </div>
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

document.getElementById('btnExportSaCSV').addEventListener('click', async () => {
  const tataId = document.getElementById('histoSaTata').value;
  if (!tataId) { alert('Sélectionnez d\'abord un tata.'); return; }
  const debut = document.getElementById('histoSaDebut').value;
  const fin   = document.getElementById('histoSaFin').value;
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
  const titre  = type === 'gie' ? 'Supprimer le GIE' : 'Supprimer l\'administrateur';
  const msg    = type === 'gie'
    ? `Êtes-vous sûr de vouloir supprimer le GIE "${nom}" ? Tous ses tatas et données seront perdus.`
    : `Êtes-vous sûr de vouloir supprimer l'administrateur "${nom}" ?`;
  const apiUrl = type === 'gie' ? `${API}/gies/${id}/` : `${API}/admin-gie/${id}/`;
  const reload = type === 'gie' ? () => { loadGIEs(); loadStats(); } : () => { loadAdmins(); };

  document.getElementById('deleteTitle').textContent   = titre;
  document.getElementById('deleteMessage').textContent = msg;
  deleteAction = { apiUrl, reload };
  new bootstrap.Modal(document.getElementById('modalDelete')).show();
}

document.getElementById('btnConfirmDelete').addEventListener('click', async function () {
  if (!deleteAction) return;
  document.getElementById('deleteBtnText').classList.add('d-none');
  document.getElementById('deleteBtnSpinner').classList.remove('d-none');
  this.disabled = true;

  try {
    const resp = await apiFetch(deleteAction.apiUrl, { method: 'DELETE' });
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
// MENU MOBILE (hamburger / drawer)
// ════════════════════════════════════════════════════
(function () {
  const sidebar   = document.querySelector('.sidebar');
  const backdrop  = document.getElementById('sidebarBackdrop');
  const btnOpen   = document.getElementById('btnMenuMobile');
  const btnClose  = document.getElementById('btnSidebarClose');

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

// ════════════════════════════════════════════════════
// INIT
// ════════════════════════════════════════════════════
loadProfil();
loadStats();
loadMiniMap();

setInterval(() => { loadStats(); loadMiniMap(); }, 30000);

window.addEventListener('resize', () => { if (miniMap) miniMap.resize(); });
