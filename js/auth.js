// --- Navigation & Auth ---
  let isLoggedIn = false;
  function switchView(id, btn) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('view-' + id).classList.add('active');
    if (btn) btn.classList.add('active');
  }

  function openLoginModal() {
    document.getElementById('login-modal').style.display = 'flex';
  }
  function closeLoginModal() {
    document.getElementById('login-modal').style.display = 'none';
    document.getElementById('login-err').style.display = 'none';
  }
  let currentUserName = '';
  function login() {
    const u = document.getElementById('login-user').value.trim().toLowerCase();
    const p = document.getElementById('login-pass').value.trim();
    const accounts = {
      admin: { pass: 'admin', role: 'admin', name: 'Admin' },
      alex: { pass: 'scout', role: 'scout', name: 'Alex' },
      jordan: { pass: 'scout', role: 'scout', name: 'Jordan' }
    };
    const acc = accounts[u];
    if (acc && acc.pass === p) {
      isLoggedIn = true;
      currentUserName = acc.name;
      closeLoginModal();
      document.querySelectorAll('.auth-only').forEach(el => {
        if (acc.role === 'scout' && (el.classList.contains('admin-only') || el.id === 'roleSelect' || el.id === 'confirmRoleBtn')) {
          el.style.display = 'none';
        } else {
          el.style.display = '';
        }
      });
      document.getElementById('roleSelect').value = acc.role;
      document.getElementById('loginBtn').style.display = 'none';
      document.getElementById('userBadge').style.display = '';
      document.getElementById('logoutBtn').style.display = '';
      renderAdmin();
      renderInsights();
      updateScoutAssignment();
    } else {
      document.getElementById('login-err').style.display = 'block';
    }
  }
  function logout() {
    isLoggedIn = false;
    document.querySelectorAll('.auth-only').forEach(el => el.style.display = 'none');
    document.getElementById('loginBtn').style.display = '';
    document.getElementById('userBadge').style.display = 'none';
    document.getElementById('logoutBtn').style.display = 'none';
    document.getElementById('netLabel').style.display = 'none';
    switchView('public', document.querySelector('.nav-btn'));
  }
