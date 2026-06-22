const API = '/api';
let mesTatas = [];
let allAlertes = [];

// ════════════════════════════════════════════════════
// FETCH AVEC JWT
// ════════════════════════════════════════════════════
async function apiFetch(url, options = {}) {
  let token = sessionStorage.getItem('access_token') || localStorage.getItem('access_token');
  if (!token) { window.location.href = '/login/'; return null; }

  options.headers = { ...options.headers, 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' };
  let resp = await fetch(url, options);

  if (resp.status === 401) {
    const refresh = sessionStorage.getItem('refresh_token') || localStorage.getItem('refresh_token');
    if (refresh) {
      const ref = await fetch(`${API}/token/refresh/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh })
      });
      if (ref.ok) {
        const data = await ref.json();
        sessionStorage.setItem('access_token', data.access);
        localStorage.setItem('access_token', data.access);
        options.headers['Authorization'] = 'Bearer ' + data.access;
        resp = await fetch(url, options);
      } else {
        window.location.href = '/login/'; return null;
      }
    } else {
      window.location.href = '/login/'; return null;
    }
  }
  return resp;
}

// ════════════════════════════════════════════════════
// NAVIGATION
// ════════════════════════════════════════════════════
const SECTIONS = ['overview', 'tatas', 'alertes', 'historique'];

document.querySelectorAll('.sidebar-link[data-section]').forEach(link => {
  link.addEventListener('click', function (e) {
    e.preventDefault();
    const target = this.dataset.section;
    document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
    this.classList.add('active');
    SECTIONS.forEach(s => { document.getElementById('section-' + s).hidden = (s !== target); });
    if (target === 'tatas')      loadMesTatas();
    if (target === 'alertes')    loadAlertes();
    if (target === 'historique') initHistorique();
  });
});

document.getElementById('refreshBtn').addEventListener('click', () => { loadStats(); loadOverviewTatas(); });

// ════════════════════════════════════════════════════
// PROFIL
// ════════════════════════════════════════════════════
async function loadProfil() {
  const resp = await apiFetch(`${API}/me/`);
  if (!resp) return;
  const user = await resp.json();

  if (user.role !== 'proprietaire') { window.location.href = '/dashboard/'; return; }

  const nom = (user.first_name && user.last_name)
    ? user.first_name + ' ' + user.last_name
    : user.username;
  document.getElementById('sidebarUsername').textContent = nom;
  document.getElementById('welcomeTitle').textContent = 'Bonjour, ' + (user.first_name || user.username);
  if (user.gie_nom) {
    document.getElementById('sidebarGie').textContent = user.gie_nom;
    document.getElementById('welcomeSub').textContent = 'GIE ' + user.gie_nom + ' — suivi de ma flotte';
  }
}

// ════════════════════════════════════════════════════
// STATS
// ════════════════════════════════════════════════════
async function loadStats() {
  const resp = await apiFetch(`${API}/stats/`);
  if (!resp || !resp.ok) return;
  const s = await resp.json();
  document.getElementById('statTatasTotal').textContent  = s.total_tatas ?? '—';
  document.getElementById('statTatasActifs').textContent = s.tatas_actifs ?? '—';
  document.getElementById('statAlertes').textContent     = (s.alertes_nouvelles ?? 0) + (s.alertes_en_cours ?? 0);
  document.getElementById('statTaux').textContent        = s.taux_moyen_passagers != null ? s.taux_moyen_passagers + ' pass.' : '—';

  const badgeA = document.getElementById('badge-alertes');
  const total  = (s.alertes_nouvelles ?? 0) + (s.alertes_en_cours ?? 0);
  if (total > 0) { badgeA.textContent = total; badgeA.classList.remove('d-none'); }
  else badgeA.classList.add('d-none');
}

// ════════════════════════════════════════════════════
// OVERVIEW TATAS (cards)
// ════════════════════════════════════════════════════
async function loadOverviewTatas() {
  const container = document.getElementById('overviewTatasContainer');
  container.innerHTML = '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';
  const resp = await apiFetch(`${API}/mes-tatas/`);
  if (!resp || !resp.ok) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Erreur de chargement.</div>';
    return;
  }
  mesTatas = await resp.json();
  if (!Array.isArray(mesTatas)) mesTatas = [];

  const badge = document.getElementById('overviewTataCount');
  badge.textContent = mesTatas.length;
  badge.classList.toggle('d-none', !mesTatas.length);

  if (!mesTatas.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-bus-front fs-2 mb-2 d-block"></i>Aucun tata assigné à votre compte.</div>';
    return;
  }

  container.innerHTML = `<div class="tata-cards-grid">${mesTatas.map(renderTataCard).join('')}</div>`;
}

function renderTataCard(t) {
  const d    = t.derniere_donnee;
  const statut = d?.statut_bord || 'inconnu';
  const taux   = d ? Math.round((d.passagers_bord / t.capacite_max) * 100) : 0;
  const couleur = taux > 100 ? '#dc3545' : taux > 80 ? '#fd7e14' : taux > 50 ? '#ffc107' : '#198754';
  const dernTx  = d ? new Date(d.created_at).toLocaleString('fr-FR', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : null;

  return `
    <div class="tata-card">
      <div class="tata-card-header">
        <div>
          <div class="tata-card-id">${t.tata_id}</div>
          <div class="tata-card-immat">${t.immatriculation}</div>
        </div>
        <span class="badge-statut ${t.statut_tata}">${t.statut_tata === 'actif' ? 'En circulation' : 'À l\'arrêt'}</span>
      </div>
      <div class="tata-card-body">
        ${d ? `
        <div class="tata-card-row">
          <span class="label">Passagers</span>
          <div style="display:flex;align-items:center;flex:1;margin-left:.75rem;">
            <div class="prog-bar"><div class="prog-bar-fill" style="width:${Math.min(taux,100)}%;background:${couleur};"></div></div>
            <span style="font-size:.78rem;font-weight:600;min-width:40px;text-align:right;">${d.passagers_bord}/${t.capacite_max}</span>
          </div>
        </div>
        <div class="tata-card-row">
          <span class="label">Statut</span>
          <span class="badge-statut ${statut}">${statut}</span>
        </div>
        <div class="tata-card-row">
          <span class="label">Vitesse</span>
          <span style="font-size:.83rem;">${d.vitesse.toFixed(1)} km/h</span>
        </div>
        <div class="tata-card-row">
          <span class="label">Dernière données</span>
          <span class="text-muted" style="font-size:.78rem;">${dernTx}</span>
        </div>` : `
        <div class="sa-empty" style="padding:1rem 0;">
          <i class="bi bi-wifi-off text-muted"></i> Aucune donnée reçue
        </div>`}
      </div>
    </div>`;
}

// ════════════════════════════════════════════════════
// MES TATAS (tableau)
// ════════════════════════════════════════════════════
async function loadMesTatas() {
  if (!mesTatas.length) {
    const resp = await apiFetch(`${API}/mes-tatas/`);
    if (resp && resp.ok) {
      const data = await resp.json();
      mesTatas = Array.isArray(data) ? data : [];
    }
  }
  afficherTatas();
  peuplerSelectHistoTata();
}

function afficherTatas() {
  const filtreStatut = document.getElementById('filtreStatutTata').value;
  const filtreRem    = document.getElementById('filtreRemplissage').value;
  const container    = document.getElementById('tatasContainer');
  const badge        = document.getElementById('tatasCount');

  let data = [...mesTatas];
  if (filtreStatut) data = data.filter(t => t.statut_tata === filtreStatut);
  if (filtreRem)    data = data.filter(t => t.derniere_donnee?.statut_bord === filtreRem);

  badge.textContent = data.length;
  badge.classList.toggle('d-none', !data.length);

  if (!data.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-bus-front fs-2 mb-2 d-block"></i>Aucun tata ne correspond aux filtres.</div>';
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr>
          <th>Tata ID</th><th>Immatriculation</th><th>Statut tata</th>
          <th>Passagers</th><th>Remplissage</th><th>Vitesse</th><th>Dernière donnée</th>
        </tr>
      </thead>
      <tbody>
        ${data.map(t => {
          const d    = t.derniere_donnee;
          const statut = d?.statut_bord || '—';
          const taux   = d ? Math.round((d.passagers_bord / t.capacite_max) * 100) : 0;
          const couleur = taux > 100 ? '#dc3545' : taux > 80 ? '#fd7e14' : taux > 50 ? '#ffc107' : '#198754';
          return `<tr>
            <td style="font-weight:700;font-family:monospace;">${t.tata_id}</td>
            <td>${t.immatriculation}</td>
            <td><span class="badge-statut ${t.statut_tata}">${t.statut_tata === 'actif' ? 'En circulation' : 'À l\'arrêt'}</span></td>
            <td>${d ? d.passagers_bord + ' / ' + t.capacite_max : '—'}</td>
            <td>
              ${d ? `<div style="display:flex;align-items:center;gap:.4rem;">
                <div class="prog-bar" style="min-width:60px;"><div class="prog-bar-fill" style="width:${Math.min(taux,100)}%;background:${couleur};"></div></div>
                <span style="font-size:.8rem;">${taux}%</span>
                <span class="badge-statut ${statut}" style="font-size:.7rem;">${statut}</span>
              </div>` : '—'}
            </td>
            <td class="text-muted" style="font-size:.85rem;">${d ? d.vitesse.toFixed(1) + ' km/h' : '—'}</td>
            <td class="text-muted" style="font-size:.8rem;">
              ${d ? new Date(d.created_at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : 'Aucune donnée'}
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

document.getElementById('filtreStatutTata').addEventListener('change', afficherTatas);
document.getElementById('filtreRemplissage').addEventListener('change', afficherTatas);
document.getElementById('btnResetFiltreTatas').addEventListener('click', () => {
  document.getElementById('filtreStatutTata').value = '';
  document.getElementById('filtreRemplissage').value = '';
  afficherTatas();
});

// ════════════════════════════════════════════════════
// ALERTES
// ════════════════════════════════════════════════════
async function loadAlertes() {
  const type   = document.getElementById('filtreTypeAlerte').value;
  const statut = document.getElementById('filtreStatutAlerte').value;
  const container = document.getElementById('alertesContainer');
  container.innerHTML = '<div class="sa-loading"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Chargement…</div>';

  let url = `${API}/alertes/`;
  const params = [];
  if (type)   params.push(`type_alerte=${type}`);
  if (statut) params.push(`statut_alerte=${statut}`);
  if (params.length) url += '?' + params.join('&');

  const resp = await apiFetch(url);
  if (!resp || !resp.ok) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Erreur de chargement.</div>';
    return;
  }
  const data = await resp.json();
  allAlertes = Array.isArray(data) ? data : [];

  const badge = document.getElementById('alertesCount');
  badge.textContent = allAlertes.length;
  badge.classList.toggle('d-none', !allAlertes.length);

  if (!allAlertes.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-bell-slash fs-2 mb-2 d-block"></i>Aucune alerte.</div>';
    return;
  }

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>Date</th><th>Tata</th><th>Type</th><th>Statut</th><th>Actions</th></tr>
      </thead>
      <tbody>
        ${allAlertes.map(a => `<tr>
          <td class="text-muted" style="font-size:.8rem;">
            ${new Date(a.created_at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}
          </td>
          <td style="font-weight:700;font-family:monospace;">${a.tata_id}</td>
          <td><span class="badge-statut surcharge" style="font-size:.72rem;">${a.type_alerte}</span></td>
          <td><span class="badge-statut ${a.statut_alerte === 'nouvelle' ? 'plein' : a.statut_alerte === 'en_cours' ? 'moyen' : 'actif'}" style="font-size:.72rem;">
            ${a.statut_alerte === 'nouvelle' ? 'Nouvelle' : a.statut_alerte === 'en_cours' ? 'En cours' : 'Traitée'}
          </span></td>
          <td>
            ${a.statut_alerte === 'nouvelle' ? `<button class="btn btn-sm btn-outline-warning rounded-pill" style="font-size:.75rem;" onclick="prendreEnCharge(${a.id}, this)">Prendre en charge</button>` : ''}
            ${a.statut_alerte === 'en_cours' ? `<button class="btn btn-sm btn-outline-success rounded-pill" style="font-size:.75rem;" onclick="traiterAlerte(${a.id}, this)">Marquer traité</button>` : ''}
            ${a.statut_alerte === 'traitee' ? '<span class="text-muted" style="font-size:.8rem;">—</span>' : ''}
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
function peuplerSelectHistoTata() {
  const sel = document.getElementById('filtreHistoTata');
  const curr = sel.value;
  sel.innerHTML = '<option value="">— Sélectionner un tata —</option>' +
    mesTatas.map(t => `<option value="${t.tata_id}">${t.tata_id} — ${t.immatriculation}</option>`).join('');
  if (curr) sel.value = curr;
}

async function initHistorique() {
  if (!mesTatas.length) {
    const resp = await apiFetch(`${API}/mes-tatas/`);
    if (resp && resp.ok) {
      const data = await resp.json();
      mesTatas = Array.isArray(data) ? data : [];
    }
  }
  peuplerSelectHistoTata();
}

document.getElementById('btnChargerHistorique').addEventListener('click', loadHistorique);

async function loadHistorique() {
  const tataId    = document.getElementById('filtreHistoTata').value;
  const debut     = document.getElementById('filtreHistoDebut').value;
  const fin       = document.getElementById('filtreHistoFin').value;
  const container = document.getElementById('historiqueContainer');
  const badge     = document.getElementById('histoCount');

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
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Erreur lors du chargement.</div>';
    return;
  }
  const data = await resp.json();
  if (!Array.isArray(data)) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-exclamation-circle text-danger fs-2 mb-2 d-block"></i>Réponse inattendue du serveur.</div>';
    return;
  }

  badge.textContent = data.length + ' entrée(s)';
  badge.classList.toggle('d-none', !data.length);

  if (!data.length) {
    container.innerHTML = '<div class="sa-empty"><i class="bi bi-clock fs-2 mb-2 d-block"></i>Aucune donnée pour cette période.</div>';
    return;
  }

  const tata = mesTatas.find(t => t.tata_id === tataId);
  const cap  = tata?.capacite_max || 50;

  container.innerHTML = `
    <table class="sa-table">
      <thead>
        <tr><th>Date</th><th>Statut</th><th>Passagers</th><th>Taux</th><th>Vitesse</th><th>Position</th><th>Envoi</th></tr>
      </thead>
      <tbody>
        ${data.map(d => {
          const taux    = Math.round((d.passagers_bord / cap) * 100);
          const couleur = taux > 100 ? '#dc3545' : taux > 80 ? '#fd7e14' : taux > 50 ? '#ffc107' : '#198754';
          return `<tr>
            <td class="text-muted" style="font-size:.8rem;">
              ${new Date(d.created_at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})}
            </td>
            <td><span class="badge-statut ${d.statut_bord}">${d.statut_bord}</span></td>
            <td>${d.passagers_bord}</td>
            <td>
              <div style="display:flex;align-items:center;gap:.4rem;">
                <div class="prog-bar" style="min-width:60px;"><div class="prog-bar-fill" style="width:${Math.min(taux,100)}%;background:${couleur};"></div></div>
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
// MENU MOBILE
// ════════════════════════════════════════════════════
(function () {
  const sidebar  = document.querySelector('.sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const btnOpen  = document.getElementById('btnMenuMobile');
  const btnClose = document.getElementById('btnSidebarClose');

  function openSidebar()  { sidebar.classList.add('sidebar-open'); backdrop.classList.add('active'); document.body.style.overflow = 'hidden'; }
  function closeSidebar() { sidebar.classList.remove('sidebar-open'); backdrop.classList.remove('active'); document.body.style.overflow = ''; }

  btnOpen.addEventListener('click', openSidebar);
  btnClose.addEventListener('click', closeSidebar);
  backdrop.addEventListener('click', closeSidebar);
  document.querySelectorAll('.sidebar-link').forEach(l => l.addEventListener('click', () => { if (window.innerWidth <= 768) closeSidebar(); }));
})();

// ════════════════════════════════════════════════════
// INIT
// ════════════════════════════════════════════════════
(async function init() {
  await loadProfil();
  loadStats();
  loadOverviewTatas();
})();
