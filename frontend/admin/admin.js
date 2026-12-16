/* TaskFlow Admin Console (Vanilla JS, MongoDB-ready) */
const API = (window.TASKFLOW_API || '') + '/api';
const state = {
  token: localStorage.getItem('tf_admin_token'),
  user: (() => { try { return JSON.parse(localStorage.getItem('tf_admin_user') || 'null'); } catch { return null; } })(),
  theme: localStorage.getItem('tf_admin_theme') || 'light',
  view: 'dashboard',
  q: { users: '', projects: '' },
  page: { users: 1, projects: 1 },
};

const $ = (s, r = document) => r.querySelector(s);
const root = $('#root');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const fmt = (s) => {
  if (!s) return '';
  const d = new Date(typeof s === 'string' && !s.includes('T') ? s.replace(' ', 'T') + 'Z' : s);
  return isNaN(d) ? s : d.toLocaleDateString([], { dateStyle: 'medium' });
};

function applyTheme(t) {
  state.theme = t;
  localStorage.setItem('tf_admin_theme', t);
  document.documentElement.setAttribute('data-theme', t);
}
applyTheme(state.theme);

function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

async function api(path, method = 'GET', body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.token) { logout(); throw new Error(data.error || 'Session expired'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function logout() {
  localStorage.removeItem('tf_admin_token');
  localStorage.removeItem('tf_admin_user');
  state.token = null; state.user = null;
  render();
}

// ---------- Login ----------
function renderLogin() {
  root.innerHTML = `
    <div class="login-wrap">
      <div class="login">
        <h1>TaskFlow Admin</h1>
        <p>Sign in with an administrator account</p>
        <form id="lf">
          <label>Email</label><input name="email" type="email" placeholder="admin@taskflow.local" required />
          <label>Password</label><input name="password" type="password" required />
          <div class="error" id="err"></div>
          <button class="btn" type="submit">Sign In</button>
        </form>
      </div>
    </div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api('/auth/login', 'POST', Object.fromEntries(new FormData(e.target)));
      if (d.user.role !== 'admin') { $('#err').textContent = 'This account does not have administrator privileges'; return; }
      state.token = d.token; state.user = d.user;
      localStorage.setItem('tf_admin_token', d.token);
      localStorage.setItem('tf_admin_user', JSON.stringify(d.user));
      render();
    } catch (err) { $('#err').textContent = err.message; }
  };
}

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

// ---------- Dashboard ----------
async function dashboard() {
  try {
    const d = await api('/admin/stats');
    const t = d.totals;
    const stat = (n, l, bg, fg, svg) => `
      <div class="stat">
        <span class="stat-icon" style="background:${bg};color:${fg}">${svg}</span>
        <div><b>${n}</b><span>${l}</span></div>
      </div>`;
    const totalTasks = Math.max(1, t.tasks);
    const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    const statusColors = { todo: '#64748b', inprogress: '#3b82f6', review: '#f59e0b', done: '#10b981' };
    const prios = { high: 'High', medium: 'Medium', low: 'Low' };
    const prioColors = { high: '#ef4444', medium: '#f59e0b', low: '#10b981' };

    $('#content').innerHTML = `
      <div class="main-head"><h2>System Overview</h2></div>
      <div class="stats">
        ${stat(t.users, 'Total Users', 'rgba(99,102,241,.14)', '#6366f1', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>')}
        ${stat(t.activeUsers, 'Active Users', 'rgba(16,185,129,.14)', '#10b981', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>')}
        ${stat(t.admins, 'Admins', 'rgba(139,92,246,.14)', '#8b5cf6', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>')}
        ${stat(t.projects, 'Projects', 'rgba(14,165,233,.14)', '#0ea5e9', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>')}
        ${stat(t.tasks, 'Total Tasks', 'rgba(245,158,11,.14)', '#f59e0b', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>')}
        ${stat(t.comments, 'Comments', 'rgba(236,72,153,.14)', '#ec4899', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>')}
      </div>
      <div class="two">
        <div class="panel"><h3>Tasks by Workflow Status</h3>
          ${Object.keys(names).map((k) => {
            const v = d.tasksByStatus[k] || 0;
            const pct = t.tasks ? Math.round((v / totalTasks) * 100) : 0;
            return `<div class="bar-row"><span class="lbl">${names[k]}</span><div class="bar"><div style="background:${statusColors[k]};width:${pct}%"></div></div><span class="val"><b>${v}</b> (${pct}%)</span></div>`;
          }).join('')}
        </div>
        <div class="panel"><h3>Tasks by Priority</h3>
          ${Object.keys(prios).map((k) => {
            const v = (d.tasksByPriority && d.tasksByPriority[k]) || 0;
            const pct = t.tasks ? Math.round((v / totalTasks) * 100) : 0;
            return `<div class="bar-row"><span class="lbl">${prios[k]}</span><div class="bar"><div style="background:${prioColors[k]};width:${pct}%"></div></div><span class="val"><b>${v}</b> (${pct}%)</span></div>`;
          }).join('')}
        </div>
      </div>
      <div class="two">
        <div class="panel"><h3>Newest Users</h3>${d.recentUsers.map((u) => `
          <div class="list-row">
            <div class="user-cell"><span class="avatar-sm">${esc(initials(u.name))}</span><span><b>${esc(u.name)}</b><br><small>${esc(u.email)}</small></span></div>
            <small>${fmt(u.created_at)}</small>
          </div>`).join('')}</div>
        <div class="panel"><h3>Newest Projects</h3>${d.recentProjects.length ? d.recentProjects.map((p) => `
          <div class="list-row">
            <div class="user-cell"><span class="avatar-sm" style="background:${esc(p.color || '#6366f1')}">${esc(initials(p.name))}</span><span><b>${esc(p.name)}</b><br><small>Owner: ${esc(p.owner_name)}</small></span></div>
            <small>${fmt(p.created_at)}</small>
          </div>`).join('') : '<div class="empty">No projects yet</div>'}</div>
      </div>`;
  } catch (e) { toast(e.message, true); }
}

// ---------- Shared List Helpers ----------
function toolbar(kind, placeholder) {
  return `<div class="toolbar"><input id="search" placeholder="${placeholder}" value="${esc(state.q[kind])}" /><button class="btn btn-light" id="searchBtn">Search</button></div>`;
}
function bindSearch(kind) {
  const go = () => { state.q[kind] = $('#search').value; state.page[kind] = 1; loadView(); };
  $('#searchBtn').onclick = go;
  $('#search').onkeydown = (e) => { if (e.key === 'Enter') go(); };
}
function pager(kind, d) {
  return `<div class="pager"><span>${d.total} total</span>
    <button class="btn btn-light btn-sm" id="prev" ${d.page <= 1 ? 'disabled' : ''}>&larr; Prev</button>
    <span>Page ${d.page} of ${d.pages}</span>
    <button class="btn btn-light btn-sm" id="next" ${d.page >= d.pages ? 'disabled' : ''}>Next &rarr;</button></div>`;
}
function bindPager(kind, d) {
  $('#prev').onclick = () => { state.page[kind] = d.page - 1; loadView(); };
  $('#next').onclick = () => { state.page[kind] = d.page + 1; loadView(); };
}

// ---------- Users ----------
async function users() {
  try {
    const d = await api(`/admin/users?q=${encodeURIComponent(state.q.users)}&page=${state.page.users}`);
    $('#content').innerHTML = `<div class="main-head"><h2>User Management</h2></div>${toolbar('users', 'Search by name or email...')}
      <div class="table-wrap"><table>
        <tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Projects</th><th>Tasks</th><th>Joined</th><th>Actions</th></tr>
        ${d.users.length ? d.users.map((u) => {
          const me = String(u.id) === String(state.user.id);
          return `<tr>
            <td><div class="user-cell"><span class="avatar-sm">${esc(initials(u.name))}</span><b>${esc(u.name)}</b></div></td>
            <td>${esc(u.email)}</td>
            <td><span class="pill ${u.role}">${u.role}</span></td>
            <td><span class="pill ${u.is_active ? 'ok' : 'off'}">${u.is_active ? 'Active' : 'Suspended'}</span></td>
            <td>${u.project_count}</td><td>${u.task_count}</td><td>${fmt(u.created_at)}</td>
            <td><div class="actions">${me ? '<small style="color:var(--muted)">(Current user)</small>' : `
              <button class="btn btn-light btn-sm" data-act="role" data-id="${esc(u.id)}" data-role="${u.role}">${u.role === 'admin' ? 'Demote' : 'Make Admin'}</button>
              <button class="btn btn-light btn-sm" data-act="active" data-id="${esc(u.id)}" data-active="${u.is_active}">${u.is_active ? 'Suspend' : 'Activate'}</button>
              <button class="btn btn-light btn-sm" data-act="pw" data-id="${esc(u.id)}">Reset PW</button>
              <button class="btn btn-danger btn-sm" data-act="del" data-id="${esc(u.id)}" data-name="${esc(u.name)}">Delete</button>`}</div></td></tr>`;
        }).join('') : '<tr><td colspan="8" class="empty">No matching users found</td></tr>'}
      </table></div>${pager('users', d)}`;
    bindSearch('users'); bindPager('users', d);
    root.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => userAction(b.dataset)));
  } catch (e) { toast(e.message, true); }
}

async function userAction(d) {
  try {
    if (d.act === 'role') await api('/admin/users/' + d.id, 'PATCH', { role: d.role === 'admin' ? 'user' : 'admin' });
    else if (d.act === 'active') await api('/admin/users/' + d.id, 'PATCH', { is_active: d.active !== '1' });
    else if (d.act === 'pw') {
      const pw = prompt('Enter new password (minimum 6 characters):');
      if (!pw) return;
      await api(`/admin/users/${d.id}/reset-password`, 'POST', { new_password: pw });
      toast('Password reset successfully'); return;
    } else if (d.act === 'del') {
      if (!confirm(`Delete user "${d.name}"? All projects owned by this user will also be deleted.`)) return;
      await api('/admin/users/' + d.id, 'DELETE');
    }
    toast('Updated successfully'); users();
  } catch (e) { toast(e.message, true); }
}

// ---------- Projects ----------
async function projects() {
  try {
    const d = await api(`/admin/projects?q=${encodeURIComponent(state.q.projects)}&page=${state.page.projects}`);
    $('#content').innerHTML = `<div class="main-head"><h2>Project Oversight</h2></div>${toolbar('projects', 'Search by project name...')}
      <div class="table-wrap"><table>
        <tr><th>Project Name</th><th>Owner</th><th>Members</th><th>Progress</th><th>Created</th><th>Actions</th></tr>
        ${d.projects.length ? d.projects.map((p) => {
          const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
          return `<tr>
            <td><div class="user-cell"><span class="avatar-sm" style="background:${esc(p.color || '#6366f1')}">${esc(initials(p.name))}</span><b>${esc(p.name)}</b></div></td>
            <td>${esc(p.owner_name)}</td><td>${p.member_count}</td>
            <td><span class="progress"><div style="width:${pct}%"></div></span>${p.done_count}/${p.task_count} (${pct}%)</td><td>${fmt(p.created_at)}</td>
            <td><div class="actions"><button class="btn btn-light btn-sm" data-view-p="${esc(p.id)}">Inspect</button>
            <button class="btn btn-danger btn-sm" data-del-p="${esc(p.id)}" data-name="${esc(p.name)}">Delete</button></div></td></tr>`;
        }).join('') : '<tr><td colspan="6" class="empty">No matching projects found</td></tr>'}
      </table></div>${pager('projects', d)}`;
    bindSearch('projects'); bindPager('projects', d);
    root.querySelectorAll('[data-view-p]').forEach((b) => (b.onclick = () => projectModal(b.dataset.viewP)));
    root.querySelectorAll('[data-del-p]').forEach((b) => (b.onclick = async () => {
      if (!confirm(`Delete project "${b.dataset.name}" and all its tasks?`)) return;
      try { await api('/admin/projects/' + b.dataset.delP, 'DELETE'); toast('Project deleted'); projects(); } catch (e) { toast(e.message, true); }
    }));
  } catch (e) { toast(e.message, true); }
}

async function projectModal(id) {
  try {
    const d = await api('/admin/projects/' + id);
    const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    $('#modalRoot').innerHTML = `<div class="overlay" id="ov"><div class="modal">
      <h3>${esc(d.project.name)}</h3>
      <p style="color:var(--muted)">${esc(d.project.description) || 'No description'}<br>Owner: <b>${esc(d.project.owner_name)}</b></p>
      <h4>Team Members (${d.members.length})</h4>
      <div>${d.members.map((m) => `<span class="pill user" style="margin:0 6px 6px 0">${esc(m.name)}${m.role === 'owner' ? ' (Owner)' : ''}</span>`).join('')}</div>
      <h4>Tasks (${d.tasks.length})</h4>
      ${d.tasks.length ? d.tasks.map((t) => `<div class="list-row"><span><b>${esc(t.title)}</b><br><small>${esc(names[t.status])} &middot; ${esc(t.priority)}${t.assignee_name ? ' &middot; ' + esc(t.assignee_name) : ''}</small></span><small>${t.comment_count} comments</small></div>`).join('') : '<div class="empty">No tasks in this project</div>'}
      <div class="modal-actions"><button class="btn btn-light" id="closeM">Close</button></div></div></div>`;
    const close = () => ($('#modalRoot').innerHTML = '');
    $('#closeM').onclick = close;
    $('#ov').onmousedown = (e) => { if (e.target.id === 'ov') close(); };
  } catch (e) { toast(e.message, true); }
}

// ---------- Start ----------
function render() {
  if (!state.token || !state.user || state.user.role !== 'admin') return renderLogin();
  renderShell(); loadView();
}
render();

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#ov')) $('#modalRoot').innerHTML = ''; });
