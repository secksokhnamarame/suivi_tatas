mapboxgl.accessToken = 'VOTRE_TOKEN_MAPBOX_ICI';
const API = '/api';
let accessToken = sessionStorage.getItem('access_token') || localStorage.getItem('access_token');
let isSuperAdmin = false;

// ── Fetch avec JWT ──
async function apiFetch(url, options = {}) {
  options.headers = {
    ...options.headers,
    'Authorization': 'Bearer ' + accessToken,
    'Content-Type': 'application/json',
  };
  let resp = await fetch(url, options);
  if (resp.status === 401) {
    const ref = await fetch(`${API}/token/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: sessionStorage.getItem('refresh_token') })
    });
    if (ref.ok) {
      const d = await ref.json();
      accessToken = d.access;
      sessionStorage.setItem('access_token', accessToken);
      options.headers['Authorization'] = 'Bearer ' + accessToken;
      resp = await fetch(url, options);
    } else {
      window.location.href = '/login/';
      return null;
    }
  }
  return resp;
}

// ── Redirection si non connecté ──
if (!accessToken) {
  window.location.href = '/login/';
}

// ── Charger profil utilisateur ──
async function loadProfil() {
  const resp = await apiFetch(`${API}/me/`);
  if (!resp) return;
  const user = await resp.json();
  isSuperAdmin = user.is_superuser;

  document.getElementById('welcomeTitle').textContent =
    'Bonjour, ' + (user.first_name || user.username);
  document.getElementById('welcomeSub').textContent =
    isSuperAdmin ? 'Super Administrateur — Vue globale plateforme'
                 : 'Administrateur GIE — ' + (user.gie_nom || '');

  const badge = document.getElementById('roleBadge');
  if (isSuperAdmin) {
    badge.innerHTML = '<i class="bi bi-shield-fill-check text-purple me-1" style="color:#6f42c1;font-size:.6rem"></i>SuperAdmin';
    badge.style.borderColor = '#6f42c1';
    document.getElementById('superadmin-banner').classList.remove('d-none');
    document.getElementById('superMetricsRow').classList.remove('d-none');
    document.getElementById('sidebar-superadmin-section').style.display = 'block';
    document.getElementById('section-gies').classList.remove('d-none');
    document.getElementById('section-admins').classList.remove('d-none');
    loadGIEs();
    loadAdmins();
  } else {
    badge.innerHTML = '<i class="bi bi-circle-fill text-success me-1" style="font-size:.5rem"></i>Admin GIE';
  }
}

// ── Charger statistiques ──
async function loadStats() {
  const resp = await apiFetch(`${API}/stats/`);
  if (!resp) return;
  const data = await resp.json();
  document.getElementById('metricTatas').textContent = data.tatas_actifs ?? '—';
  document.getElementById('metricSurcharges').textContent = data.surcharges_actives ?? '0';
  document.getElementById('metricAlertes').textContent = data.alertes_nouvelles ?? '0';
  document.getElementById('metricPassagers').textContent = data.passagers_aujourd_hui ?? '—';
  if (isSuperAdmin) {
    document.getElementById('metricGies').textContent = data.total_gies ?? '—';
    document.getElementById('metricTatasTotal').textContent = data.total_tatas ?? '—';
  }
  const nb = data.alertes_nouvelles ?? 0;
  if (nb > 0) {
    const badge = document.getElementById('badge-nb-alertes');
    badge.textContent = nb;
    badge.classList.remove('d-none');
    document.getElementById('alertesCount').textContent = nb;
    document.getElementById('alertesCount').style.display = 'inline';
  }
}

// ── Charger alertes ──
async function loadAlertes() {
  const resp = await apiFetch(`${API}/alertes/`);
  if (!resp) return;
  const data = await resp.json();
  const container = document.getElementById('alertesList');

  if (!data.length) {
    container.innerHTML = '<div class="text-center text-muted py-4"><i class="bi bi-check-circle text-success fs-4 d-block mb-2"></i>Aucune alerte en cours</div>';
    return;
  }

  container.innerHTML = data.slice(0, 8).map(a => {
    const isLue = a.statut_alerte === 'lue';
    const isSurcharge = a.type_alerte === 'surcharge';
    return `
      <div class="alert-item ${isLue ? 'opacity-50' : ''}">
        <div class="alert-badge ${isSurcharge ? 'surcharge' : 'heartbeat'} ${isLue ? 'lue' : ''}">
          <i class="bi ${isSurcharge ? 'bi-exclamation-triangle-fill' : 'bi-wifi-off'}"></i>
        </div>
        <div class="flex-grow-1">
          <div style="font-weight:600; font-size:.9rem;">
            Tata ${a.tata_id} —
            ${isSurcharge ? 'Surcharge détectée' : 'Hors ligne'}
          </div>
          <div style="font-size:.8rem; color:#6c757d;">
            ${a.taux_remplissage ? a.taux_remplissage + '% de remplissage · ' : ''}
            ${new Date(a.date_alerte).toLocaleString('fr-FR')}
          </div>
        </div>
        ${!isLue ? `<button class="btn btn-sm btn-outline-secondary rounded-pill"
          onclick="marquerLue(${a.id}, this)" style="font-size:.75rem; white-space:nowrap;">
          <i class="bi bi-eye me-1"></i>Marquer lue
        </button>` : '<span class="badge bg-light text-muted">Lue</span>'}
      </div>
    `;
  }).join('');
}

// ── Marquer alerte comme lue ──
async function marquerLue(id, btn) {
  const resp = await apiFetch(`${API}/alertes/${id}/traiter/`, { method: 'PATCH' });
  if (resp && resp.ok) {
    btn.closest('.alert-item').classList.add('opacity-50');
    btn.outerHTML = '<span class="badge bg-light text-muted">Lue</span>';
    loadStats();
  }
}

// ── Charger GIEs (SuperAdmin) ──
async function loadGIEs() {
  const resp = await apiFetch(`${API}/gies/`);
  if (!resp) return;
  const data = await resp.json();
  const container = document.getElementById('giesList');
  if (!data.length) {
    container.innerHTML = '<div class="text-center text-muted py-3">Aucun GIE enregistré</div>';
    return;
  }
  container.innerHTML = data.map(g => `
    <div class="gie-card">
      <div>
        <div class="gie-name"><i class="bi bi-diagram-3 me-2 text-primary"></i>${g.nom_gie}</div>
        <div class="gie-meta">${g.nb_tatas_actifs ?? 0} tatas actifs · Créé le ${new Date(g.created_at).toLocaleDateString('fr-FR')}</div>
      </div>
      <div class="d-flex gap-2">
        <button class="btn btn-sm btn-outline-primary rounded-pill" style="font-size:.75rem;">
          <i class="bi bi-pencil"></i>
        </button>
        <button class="btn btn-sm btn-outline-danger rounded-pill" style="font-size:.75rem;">
          <i class="bi bi-trash"></i>
        </button>
      </div>
    </div>
  `).join('');
}

// ── Charger Admins (SuperAdmin) ──
async function loadAdmins() {
  const resp = await apiFetch(`${API}/admin-gie/`);
  if (!resp) return;
  const data = await resp.json();
  const container = document.getElementById('adminsList');
  if (!data.length) {
    container.innerHTML = '<div class="text-center text-muted py-3">Aucun administrateur</div>';
    return;
  }
  container.innerHTML = `
    <table class="table table-hover mb-0" style="font-size:.9rem;">
      <thead class="table-light">
        <tr>
          <th>Nom</th><th>Email</th><th>GIE</th><th>Créé le</th><th></th>
        </tr>
      </thead>
      <tbody>
        ${data.map(a => `
          <tr>
            <td class="fw-600">${a.username}</td>
            <td class="text-muted">${a.email || '—'}</td>
            <td><span class="badge bg-light text-dark border">${a.gie_nom || '—'}</span></td>
            <td class="text-muted">${new Date(a.created_at).toLocaleDateString('fr-FR')}</td>
            <td>
              <button class="btn btn-sm btn-outline-danger rounded-pill" style="font-size:.75rem;">
                <i class="bi bi-trash"></i>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

// ── Mini carte Mapbox ──
function initMiniMap() {
    mapboxgl.accessToken = 'VOTRE_TOKEN_MAPBOX_ICI';

    const map = new mapboxgl.Map({
        container: 'mini-map',
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [-17.4441, 14.6937],
        zoom: 12
    });

    map.addControl(new mapboxgl.NavigationControl(), 'top-right');

    fetch('/api/tatas/')
        .then(r => r.json())
        .then(tatas => {
            tatas.forEach(t => {
                if (!t.derniere_donnee) return;
                const { latitude: lat, longitude: lng, statut_bord } = t.derniere_donnee;
                const color = statut_bord === 'surcharge' ? '#dc3545'
                            : statut_bord === 'plein'     ? '#fd7e14'
                            : statut_bord === 'moyen'     ? '#ffc107'
                            : '#198754';

                const el = document.createElement('div');
                el.style.cssText = [
                    'width:28px', 'height:28px',
                    'background-color:' + color,
                    'border-radius:8px',
                    'border:2px solid rgba(255,255,255,0.9)',
                    'box-shadow:0 2px 6px rgba(0,0,0,0.3)',
                    'display:flex', 'align-items:center', 'justify-content:center',
                    'cursor:pointer'
                ].join(';');
                el.innerHTML = '<i class="bi bi-bus-front-fill" style="color:#fff;font-size:13px;"></i>';

                const popup = new mapboxgl.Popup({ offset: 20 })
                    .setHTML(`<b>${t.tata_id}</b><br>${t.immatriculation}<br><span style="color:${color}">${statut_bord}</span>`);

                new mapboxgl.Marker({ element: el, anchor: 'center' })
                    .setLngLat([lng, lat])
                    .setPopup(popup)
                    .addTo(map);
            });
        });
}

// ── Graphique surcharges par heure ──
function initChart() {
  const ctx = document.getElementById('chartSurcharges').getContext('2d');
  apiFetch(`${API}/stats/`).then(r => r?.json()).then(data => {
    const heures = data?.surcharges_par_heure || Array(24).fill(0);
    new Chart(ctx, {
      type: 'bar',
      data: {
        labels: Array.from({length: 24}, (_, i) => i + 'h'),
        datasets: [{
          label: 'Surcharges',
          data: heures,
          backgroundColor: heures.map(v =>
            v > 5 ? '#dc354580' : v > 2 ? '#fd7e1480' : '#0d6efd40'
          ),
          borderRadius: 6,
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } }
      }
    });
  });
}

// ── Déconnexion ──
document.getElementById('logoutBtn').addEventListener('click', (e) => {
  e.preventDefault();
  sessionStorage.removeItem('access_token');
  sessionStorage.removeItem('refresh_token');
  window.location.href = '/login/';
});

// ── Menu mobile ──
(function () {
  const sidebar  = document.querySelector('.sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const btnOpen  = document.getElementById('btnMenuMobile');
  const btnClose = document.getElementById('btnSidebarClose');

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

// ── Init ──
loadProfil();
loadStats();
loadAlertes();
initMiniMap();
initChart();

setInterval(() => { loadStats(); loadAlertes(); }, 30000);
