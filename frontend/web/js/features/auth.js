// ---------- Auth ----------
function saveAuth(data) {
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('tf_token', data.token);
  localStorage.setItem('tf_user', JSON.stringify(data.user));
}
function logout() {
  localStorage.removeItem('tf_token');
  localStorage.removeItem('tf_user');
  state.token = null; state.user = null; state.project = null;
  if (state.socket) { state.socket.disconnect(); state.socket = null; }
  location.hash = '#/login';
  render();
}

function renderAuth(mode) {
  const isLogin = mode === 'login';
  app.innerHTML = `
    <div class="auth-page">
      <div class="auth-wrap">
        <div class="auth-brand">
          <span class="brand-logo">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>
          </span>
          <span>TaskFlow</span>
        </div>
        <p class="sub">${isLogin ? 'Welcome back! Sign in to manage your projects and team boards.' : 'Create your free workspace account to start collaborating.'}</p>
        <form id="authForm">
          ${isLogin ? '' : '<label>Full Name</label><input name="name" placeholder="Jane Doe" required />'}
          <label>Email Address</label><input name="email" type="email" placeholder="you@company.com" required />
          <label>Password</label><input name="password" type="password" minlength="6" placeholder="Minimum 6 characters" required />
          <div class="error" id="authErr"></div>
          <button class="btn" type="submit">${isLogin ? 'Sign In' : 'Create Account'}</button>
        </form>
        <div class="switch">${isLogin
          ? 'Don\'t have an account? <a href="#/register">Create one</a>'
          : 'Already have an account? <a href="#/login">Sign in</a>'}</div>
        ${isLogin && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '<div class="demo-box"><b>Local dev admin:</b> admin@taskflow.local / Admin@123</div>' : ''}
      </div>
    </div>`;
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const data = await api(isLogin ? '/auth/login' : '/auth/register', 'POST', f);
      saveAuth(data);
      location.hash = '#/projects';
      render();
    } catch (err) { $('#authErr').textContent = err.message; }
  };
}
