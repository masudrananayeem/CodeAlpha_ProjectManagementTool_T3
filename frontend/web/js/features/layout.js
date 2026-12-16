// ---------- Shared top bar (har logged-in page e) ----------
const ICON = {
  logo: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  menu: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
  bell: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  logout: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  theme: '<svg class="theme-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></svg>',
};

function initLayout(active) {
  const isAdmin = state.user.role === 'admin';
  const bar = $('#topbar');
  bar.className = 'topbar';
  bar.innerHTML = `
    <div class="topbar-left">
      <button id="menuBtn" class="icon-btn menu-btn" aria-label="Open menu" aria-expanded="false" aria-controls="mobileMenu">${ICON.menu}</button>
      <a href="/projects" class="brand"><span class="brand-logo">${ICON.logo}</span><span class="brand-text">TaskFlow</span></a>
      <nav class="main-nav" aria-label="Main">
        <a href="/projects" class="nav-item ${active === 'projects' ? 'active' : ''}">Projects</a>
        <a href="/my-tasks" class="nav-item ${active === 'my-tasks' ? 'active' : ''}">My Tasks <span class="nav-pill hidden" data-count>0</span></a>
        <a href="/notifications" class="nav-item ${active === 'notifications' ? 'active' : ''}">Notifications</a>
      </nav>
    </div>
    <div class="topbar-right">
      <button id="themeToggle" class="icon-btn" title="Toggle dark mode" aria-label="Toggle dark mode">${ICON.theme}</button>
      <div class="notif-wrap">
        <button id="notifBtn" class="icon-btn" title="Notifications" aria-label="Notifications">${ICON.bell}<span id="notifBadge" class="badge hidden">0</span></button>
        <div id="notifPanel" class="notif-panel hidden">
          <div class="notif-head">
            <strong>Notifications</strong>
            <div class="notif-actions">
              <button id="markRead" class="link-btn">Mark read</button>
              <button id="clearNotifs" class="link-btn danger-link">Clear</button>
            </div>
          </div>
          <div id="notifList"></div>
          <a href="/notifications" class="notif-all">View all notifications &rarr;</a>
        </div>
      </div>
      ${isAdmin ? '<a href="/admin/" class="btn btn-ghost btn-sm desk-only">Admin</a>' : ''}
      <a href="/account" id="profileBtn" class="user-chip ${active === 'account' ? 'active' : ''}" title="Account &amp; profile">
        <span class="avatar sm">${esc(initials(state.user.name))}</span>
        <span class="user-name">${esc(state.user.name)}</span>
      </a>
      <button id="logoutBtn" class="icon-btn desk-only" title="Logout" aria-label="Logout">${ICON.logout}</button>
    </div>
    <nav id="mobileMenu" class="mobile-menu hidden" aria-label="Mobile">
      <a href="/projects" class="${active === 'projects' ? 'active' : ''}">Projects</a>
      <a href="/my-tasks" class="${active === 'my-tasks' ? 'active' : ''}">My Tasks <span class="nav-pill hidden" data-count>0</span></a>
      <a href="/notifications" class="${active === 'notifications' ? 'active' : ''}">Notifications</a>
      <a href="/account" class="${active === 'account' ? 'active' : ''}">Account &amp; Password</a>
      ${isAdmin ? '<a href="/admin/">Admin Panel</a>' : ''}
      <button id="logoutBtn2" type="button">Logout</button>
    </nav>`;
  applyTheme(state.theme);

  $('#themeToggle').onclick = toggleTheme;
  $('#logoutBtn').onclick = logout;
  $('#logoutBtn2').onclick = logout;
  const menu = $('#mobileMenu'), mbtn = $('#menuBtn');
  const setMenu = (open) => { menu.classList.toggle('hidden', !open); mbtn.setAttribute('aria-expanded', String(open)); };
  mbtn.onclick = (e) => { e.stopPropagation(); setMenu(menu.classList.contains('hidden')); };
  document.addEventListener('click', (e) => { if (!e.target.closest('#mobileMenu') && !e.target.closest('#menuBtn')) setMenu(false); });

  initNotifications();
  connectSocket();
  updateMyTasksCount();
}
