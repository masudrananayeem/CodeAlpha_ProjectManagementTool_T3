// ---------- Admin shell: sidebar (desktop) / drawer (mobile) ----------
const NAV = [
  { key: 'dashboard', label: 'Dashboard', href: '/admin/', icon: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>' },
  { key: 'users', label: 'Users', href: '/admin/users', icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
  { key: 'projects', label: 'Projects', href: '/admin/projects', icon: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>' },
  { key: 'announce', label: 'Announcements', href: '/admin/announcements', icon: '<path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16 8a5 5 0 0 1 0 8"/>' },
  { key: 'audit', label: 'Audit Log', href: '/admin/audit', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/>' },
];
const svg = (inner, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const LOGO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>';

function renderShell(active) {
  $('#root').innerHTML = `
    <div class="layout">
      <header class="mobile-bar">
        <button class="menu-toggle" id="navToggle" aria-label="Open menu" aria-expanded="false">${svg('<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>', 22)}</button>
        <span class="brand-logo">${LOGO}</span><b>TaskFlow Admin</b>
      </header>
      <div class="backdrop" id="backdrop"></div>
      <aside class="side" id="side">
        <div class="brand">
          <span class="brand-logo">${LOGO}</span>
          <div>TaskFlow<small>Admin Console</small></div>
        </div>
        ${NAV.map((n) => `<a class="nav ${n.key === active ? 'active' : ''}" href="${n.href}">${svg(n.icon)}<span>${n.label}</span></a>`).join('')}
        <div class="spacer"></div>
        <button class="nav" id="themeBtn" type="button">${svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>')}<span>${state.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span></button>
        <a class="web-link" href="/">&larr; Back to Web App</a>
        <div class="me">${esc(state.user.email)}</div>
        <button class="nav" id="logout" type="button">${svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>')}<span>Logout</span></button>
      </aside>
      <main class="main" id="content"></main>
    </div>`;
  const side = $('#side'), btn = $('#navToggle');
  const setOpen = (o) => { side.classList.toggle('open', o); $('#backdrop').classList.toggle('show', o); btn.setAttribute('aria-expanded', String(o)); document.body.classList.toggle('nav-open', o); };
  btn.onclick = () => setOpen(!side.classList.contains('open'));
  $('#backdrop').onclick = () => setOpen(false);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setOpen(false); closeModal(); } });
  $('#themeBtn').onclick = () => { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); $('#themeBtn span').textContent = state.theme === 'dark' ? 'Light Mode' : 'Dark Mode'; };
  $('#logout').onclick = logout;
}

// Search + filter bar helper (URL te state rakhe)
function pageState(defaults, sizes) {
  const q = { page: intParam('page', 1), limit: intParam('limit', defaults.limit) };
  if (!sizes.includes(q.limit)) q.limit = defaults.limit;
  Object.keys(defaults).forEach((k) => { if (k !== 'limit' && k !== 'page') q[k] = getParams().get(k) || defaults[k]; });
  return q;
}
function pushState(q, defaults) {
  const o = {};
  Object.keys(q).forEach((k) => { o[k] = (q[k] === defaults[k] || (k === 'page' && q[k] === 1)) ? '' : q[k]; });
  setParams(o);
}
