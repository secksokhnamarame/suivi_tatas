(function () {
  const DASHBOARDS = {
    'super_admin':  '/super-admin/',
    'admin_gie':    '/admin-gie/',
    'proprietaire': '/proprietaire/',
  };

  const el   = document.getElementById('nav-admin-item');
  const link = el ? el.querySelector('a') : null;
  if (!el || !link) return;

  const token = sessionStorage.getItem('access_token') || localStorage.getItem('access_token');
  const role  = localStorage.getItem('user_role');
  const path  = window.location.pathname;

  // ── Mettre à jour le bouton Mon espace si connecté ──
  if (token && role && DASHBOARDS[role]) {
    link.href      = DASHBOARDS[role];
    link.innerHTML = `<i class="bi bi-speedometer2" style="font-size:.85rem;"></i>Mon espace`;
  }

  // ── Activer "Carte" si on est sur /carte/ ──
  const carteLink = document.querySelector('a.nav-link-custom[href*="carte"]');
  if (carteLink && path.startsWith('/carte')) {
    carteLink.classList.add('nav-active');
  }

  // ── Activer "Mon espace" si on est sur un dashboard ──
  const dashPaths = ['/super-admin/', '/admin-gie/', '/proprietaire/'];
  if (dashPaths.some(p => path.startsWith(p))) {
    link.classList.add('nav-active');
  }
})();
