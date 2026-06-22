(function () {
  const statTatas   = document.getElementById('stat-tatas');
  const statLignes  = document.getElementById('stat-lignes');
  const statArrets  = document.getElementById('stat-arrets');
  const busCardBody = document.getElementById('bus-card-body');
  const busCardTime = document.getElementById('bus-card-time');

  let lastUpdate = null;
  let lignesMap  = {};

  function colorClass(statut) {
    if (statut === 'surcharge') return 'red';
    if (statut === 'plein')     return 'yellow';
    return 'green';
  }

  function barColor(statut) {
    if (statut === 'surcharge') return '#f87171';
    if (statut === 'plein')     return '#facc15';
    return '#4ade80';
  }

  function updateTimer() {
    if (!lastUpdate || !busCardTime) return;
    const s = Math.round((Date.now() - lastUpdate) / 1000);
    busCardTime.textContent = s < 60
      ? `Mis à jour il y a ${s}s`
      : `Mis à jour il y a ${Math.floor(s / 60)}min`;
  }

  async function refresh() {
    try {
      const [rT, rL, rA] = await Promise.all([
        fetch('/api/tatas/'),
        fetch('/api/lignes/'),
        fetch('/api/arrets/'),
      ]);
      if (!rT.ok || !rL.ok || !rA.ok) return;

      const tatas  = await rT.json();
      const lignes = await rL.json();
      const arrets = await rA.json();

      lignesMap = {};
      lignes.forEach(l => { lignesMap[l.id] = l; });

      const actifs = tatas.filter(t => t.statut_tata === 'actif');
      if (statTatas)  statTatas.textContent  = actifs.length;
      if (statLignes) statLignes.textContent = lignes.length;
      if (statArrets) statArrets.textContent = arrets.length;

      if (busCardBody) {
        const top3 = actifs.slice(0, 3);
        if (top3.length === 0) {
          busCardBody.innerHTML = `
            <div style="text-align:center;padding:1.5rem 1rem;
                        color:rgba(255,255,255,.4);font-family:'Inter',sans-serif;font-size:.85rem;">
              <i class="bi bi-bus-front" style="font-size:1.5rem;display:block;margin-bottom:.5rem;"></i>
              Aucun tata actif pour le moment
            </div>`;
        } else {
          busCardBody.innerHTML = top3.map(t => {
            const d      = t.derniere_donnee;
            const statut = d ? d.statut_bord : 'vide';
            const pass   = d ? d.passagers_bord : 0;
            const pct    = Math.min(100, Math.round((pass / (t.capacite_max || 1)) * 100));
            const ligne  = t.ligne_id ? lignesMap[t.ligne_id] : null;
            const ligneTxt = ligne
              ? `${ligne.point_depart} → ${ligne.point_arrivee}`
              : (t.ligne_id ? `Ligne ${t.ligne_id}` : 'Non assigné');
            const pctHtml = statut === 'surcharge'
              ? `<span style="color:#f87171">Surcharge</span>`
              : `${pct}%`;
            return `
              <div class="bus-row">
                <div class="bus-icon-box ${colorClass(statut)}"><i class="bi bi-bus-front-fill"></i></div>
                <div class="bus-info">
                  <div class="bus-id">${t.tata_id}</div>
                  <div class="bus-line">${ligneTxt}</div>
                </div>
                <div class="bus-fill">
                  <div class="fill-bar-wrap">
                    <div class="fill-bar" style="width:${pct}%;background:${barColor(statut)};"></div>
                  </div>
                  <div class="fill-pct">${pctHtml}</div>
                </div>
              </div>`;
          }).join('');
        }
      }

      lastUpdate = Date.now();
      if (busCardTime) busCardTime.textContent = "Mis à jour à l'instant";

    } catch (e) {
      console.warn('Stats refresh error:', e);
    }
  }

  setInterval(updateTimer, 1000);
  setInterval(refresh, 30000);
  refresh();
})();
