// ---------- Shell ----------
function renderShell() {
  const nav = (k, l, icon) => `<button class="nav ${state.view === k ? 'active' : ''}" data-view="${k}">${icon}<span>${l}</span></button>`;
  root.innerHTML = `
    <div class="layout">
      <aside class="side">
        <div class="brand">
          <span class="brand-logo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg></span>
          <div>TaskFlow<small>Admin Console</small></div>
        </div>
        ${nav('dashboard', 'Dashboard', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>')}
        ${nav('users', 'Users', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>')}
        ${nav('projects', 'Projects', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>')}
        <div class="spacer"></div>
        <button class="nav" id="themeBtn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg><span>${state.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span></button>
        <a class="web-link" href="/">&larr; Back to Web App</a>
        <div class="me">${esc(state.user.email)}</div>
        <button class="nav" id="logout"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg><span>Logout</span></button>
      </aside>
      <main class="main" id="content"></main>
    </div>`;
  root.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { state.view = b.dataset.view; renderShell(); loadView(); }));
  $('#themeBtn').onclick = () => { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); renderShell(); loadView(); };
  $('#logout').onclick = logout;
}

function loadView() {
  const c = $('#content');
  c.innerHTML = '<div class="empty">Loading...</div>';
  return { dashboard: dashboard, users: users, projects: projects }[state.view]();
}
