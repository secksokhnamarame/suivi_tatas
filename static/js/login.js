const API_BASE = '/api';

// ══════════════════════════════════════════════
// UTILITAIRES
// ══════════════════════════════════════════════

function togglePwd(inputId, iconId) {
  const input = document.getElementById(inputId);
  const icon  = document.getElementById(iconId);
  if (input.type === 'password') {
    input.type  = 'text';
    icon.className = 'bi bi-eye-slash';
  } else {
    input.type  = 'password';
    icon.className = 'bi bi-eye';
  }
}

function showMsg(boxId, textId, msg, isError = true) {
  const box = document.getElementById(boxId);
  if (textId) document.getElementById(textId).textContent = msg;
  box.classList.toggle('show', true);
  if (isError) {
    document.getElementById('forgotSuccess')?.classList.remove('show');
  }
}

function hideMsg(boxId) {
  document.getElementById(boxId)?.classList.remove('show');
}

// ══════════════════════════════════════════════
// GESTION DES ÉTATS (login / forgot / reset)
// ══════════════════════════════════════════════

function showState(state) {
  document.getElementById('state-login').hidden  = (state !== 'login');
  document.getElementById('state-forgot').hidden = (state !== 'forgot');
  document.getElementById('state-reset').hidden  = (state !== 'reset');
}

// ══════════════════════════════════════════════
// ÉTAT 1 — CONNEXION
// ══════════════════════════════════════════════

document.getElementById('togglePassword').addEventListener('click', () =>
  togglePwd('password', 'eyeIcon')
);

function showLoginError(msg) {
  showMsg('errorMsg', 'errorText', msg, true);
}
function hideLoginError() {
  hideMsg('errorMsg');
}

function setLoginLoading(on) {
  document.getElementById('btnText').classList.toggle('d-none', on);
  document.getElementById('btnSpinner').classList.toggle('d-none', !on);
  document.getElementById('loginBtn').disabled = on;
}

const REDIRECTIONS = {
  'super_admin':  '/super-admin/',
  'admin_gie':    '/admin-gie/',
  'proprietaire': '/proprietaire/',
};

function redirigerParRole(role) {
  window.location.href = REDIRECTIONS[role] || '/';
}

// Vérification au chargement : déjà connecté ?
(async function checkSession() {
  const token = sessionStorage.getItem('access_token') || localStorage.getItem('access_token');
  if (!token) return;
  try {
    const resp = await fetch(`${API_BASE}/me/`, {
      headers: { 'Authorization': 'Bearer ' + token }
    });
    if (resp.ok) {
      const me = await resp.json();
      if (me.role && REDIRECTIONS[me.role]) redirigerParRole(me.role);
    }
  } catch (_) {}
})();

async function login() {
  hideLoginError();
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;

  if (!username || !password) {
    showLoginError('Veuillez remplir tous les champs.');
    return;
  }

  setLoginLoading(true);
  try {
    const resp = await fetch(`${API_BASE}/token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await resp.json();

    if (!resp.ok) {
      showLoginError("Identifiants incorrects. Vérifiez votre nom d'utilisateur et mot de passe.");
      return;
    }

    sessionStorage.setItem('access_token', data.access);
    sessionStorage.setItem('refresh_token', data.refresh);
    localStorage.setItem('access_token', data.access);
    localStorage.setItem('refresh_token', data.refresh);

    const meResp = await fetch(`${API_BASE}/me/`, {
      headers: { 'Authorization': 'Bearer ' + data.access }
    });
    if (!meResp.ok) {
      showLoginError('Connexion réussie mais impossible de récupérer votre profil. Réessayez.');
      return;
    }
    const me = await meResp.json();
    localStorage.setItem('user_role', me.role || '');

    if (!REDIRECTIONS[me.role]) {
      showLoginError('Rôle non reconnu. Contactez un administrateur.');
      return;
    }
    redirigerParRole(me.role);

  } catch (err) {
    showLoginError('Erreur de connexion. Vérifiez votre réseau.');
  } finally {
    setLoginLoading(false);
  }
}

document.getElementById('loginBtn').addEventListener('click', login);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !document.getElementById('state-login').hidden) login();
});

// ══════════════════════════════════════════════
// ÉTAT 2 — MOT DE PASSE OUBLIÉ
// ══════════════════════════════════════════════

document.getElementById('btnForgotPassword').addEventListener('click', (e) => {
  e.preventDefault();
  showState('forgot');
  document.getElementById('resetIdentifiant').focus();
});

document.getElementById('btnBackToLogin').addEventListener('click', () => {
  showState('login');
  hideMsg('forgotError');
  hideMsg('forgotSuccess');
});

function setResetLoading(on) {
  document.getElementById('resetBtnText').classList.toggle('d-none', on);
  document.getElementById('resetBtnSpinner').classList.toggle('d-none', !on);
  document.getElementById('btnEnvoyerReset').disabled = on;
}

document.getElementById('btnEnvoyerReset').addEventListener('click', async () => {
  hideMsg('forgotError');
  hideMsg('forgotSuccess');

  const identifiant = document.getElementById('resetIdentifiant').value.trim();
  if (!identifiant) {
    showMsg('forgotError', 'forgotErrorText', 'Veuillez saisir votre adresse email.');
    return;
  }
  if (!identifiant.includes('@')) {
    showMsg('forgotError', 'forgotErrorText', 'Veuillez saisir une adresse email valide.');
    return;
  }

  setResetLoading(true);
  try {
    const resp = await fetch(`${API_BASE}/password-reset/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiant }),
    });
    const data = await resp.json();

    if (!resp.ok) {
      showMsg('forgotError', 'forgotErrorText', data.error || 'Une erreur est survenue.');
    } else {
      document.getElementById('forgotError').classList.remove('show');
      document.getElementById('forgotSuccess').classList.add('show');
      document.getElementById('forgotSuccessText').textContent = data.message;
      document.getElementById('resetIdentifiant').value = '';
      document.getElementById('btnEnvoyerReset').disabled = true;
    }
  } catch (_) {
    showMsg('forgotError', 'forgotErrorText', 'Erreur réseau. Réessayez.');
  } finally {
    setResetLoading(false);
  }
});

// ══════════════════════════════════════════════
// ÉTAT 3 — NOUVEAU MOT DE PASSE
// ══════════════════════════════════════════════

document.getElementById('toggleNewPwd').addEventListener('click', () =>
  togglePwd('newPassword', 'eyeNew')
);
document.getElementById('toggleConfirmPwd').addEventListener('click', () =>
  togglePwd('confirmPassword', 'eyeConfirm')
);

// Indicateur de force du mot de passe
document.getElementById('newPassword').addEventListener('input', function () {
  const val  = this.value;
  const fill = document.getElementById('pwdStrengthFill');
  const lbl  = document.getElementById('pwdStrengthLabel');

  let score = 0;
  if (val.length >= 8)  score++;
  if (/[A-Z]/.test(val)) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[^A-Za-z0-9]/.test(val)) score++;

  const configs = [
    { w: '0%',   bg: '#e9ecef', txt: '' },
    { w: '25%',  bg: '#ef4444', txt: 'Faible' },
    { w: '50%',  bg: '#f97316', txt: 'Moyen' },
    { w: '75%',  bg: '#eab308', txt: 'Bon' },
    { w: '100%', bg: '#22c55e', txt: 'Fort' },
  ];
  const cfg = configs[val.length === 0 ? 0 : score] || configs[0];
  fill.style.width      = cfg.w;
  fill.style.background = cfg.bg;
  lbl.textContent       = cfg.txt;
  lbl.style.color       = cfg.bg;
});

function setConfirmLoading(on) {
  document.getElementById('confirmBtnText').classList.toggle('d-none', on);
  document.getElementById('confirmBtnSpinner').classList.toggle('d-none', !on);
  document.getElementById('btnConfirmerReset').disabled = on;
}

document.getElementById('btnConfirmerReset').addEventListener('click', async () => {
  hideMsg('resetError');
  hideMsg('resetSuccess');

  const newPassword     = document.getElementById('newPassword').value;
  const confirmPassword = document.getElementById('confirmPassword').value;

  if (!newPassword || !confirmPassword) {
    showMsg('resetError', 'resetErrorText', 'Veuillez remplir les deux champs.');
    return;
  }
  if (newPassword !== confirmPassword) {
    showMsg('resetError', 'resetErrorText', 'Les mots de passe ne correspondent pas.');
    return;
  }
  if (newPassword.length < 8) {
    showMsg('resetError', 'resetErrorText', 'Le mot de passe doit contenir au moins 8 caractères.');
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const uid   = params.get('uid');
  const token = params.get('token');

  setConfirmLoading(true);
  try {
    const resp = await fetch(`${API_BASE}/password-reset/confirm/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid, token, new_password: newPassword, confirm_password: confirmPassword }),
    });
    const data = await resp.json();

    if (!resp.ok) {
      showMsg('resetError', 'resetErrorText', data.error || 'Une erreur est survenue.');
    } else {
      hideMsg('resetError');
      document.getElementById('resetSuccess').classList.add('show');
      document.getElementById('resetSuccessText').textContent = data.message;
      document.getElementById('newPassword').value     = '';
      document.getElementById('confirmPassword').value = '';
      document.getElementById('btnConfirmerReset').disabled = true;
      // Redirection automatique vers login après 2.5s
      setTimeout(() => {
        window.location.href = '/login/';
      }, 2500);
    }
  } catch (_) {
    showMsg('resetError', 'resetErrorText', 'Erreur réseau. Réessayez.');
  } finally {
    setConfirmLoading(false);
  }
});

// ══════════════════════════════════════════════
// INITIALISATION : détecter si c'est un lien de reset
// ══════════════════════════════════════════════
(function init() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('action') === 'reset' && params.get('uid') && params.get('token')) {
    showState('reset');
    document.getElementById('newPassword').focus();
  } else {
    showState('login');
  }
})();
