/* TaskFlow Admin Panel (vanilla JS) */
const API = (window.TASKFLOW_API || '') + '/api';
const state = {
  token: localStorage.getItem('tf_admin_token'),
  user: JSON.parse(localStorage.getItem('tf_admin_user') || 'null'),
  view: 'dashboard',
  q: { users: '', projects: '' },
  page: { users: 1, projects: 1 },
};

const $ = (s, r = document) => r.querySelector(s);
const root = $('#root');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { if (!s) return ''; const d = new Date(s.replace(' ', 'T') + 'Z'); return isNaN(d) ? s : d.toLocaleDateString([], { dateStyle: 'medium' }); };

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
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function logout() {
  localStorage.removeItem('tf_admin_token');
  localStorage.removeItem('tf_admin_user');
  state.token = null; state.user = null;
  render();
}

// ---------- login ----------
function renderLogin() {
  root.innerHTML = `
    <div class="login">
      <h1>TaskFlow Admin</h1><p>Admin account diye login koro</p>
      <form id="lf">
        <label>Email</label><input name="email" type="email" required />
        <label>Password</label><input name="password" type="password" required />
        <div class="error" id="err"></div>
        <button class="btn" type="submit">Login</button>
      </form>
    </div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api('/auth/login', 'POST', Object.fromEntries(new FormData(e.target)));
      if (d.user.role !== 'admin') { $('#err').textContent = 'Ei account admin noy'; return; }
      state.token = d.token; state.user = d.user;
      localStorage.setItem('tf_admin_token', d.token);
      localStorage.setItem('tf_admin_user', JSON.stringify(d.user));
      render();
    } catch (err) { $('#err').textContent = err.message; }
  };
}

// ---------- shell ----------
function renderShell() {
  const nav = (k, l) => `<button class="nav ${state.view === k ? 'active' : ''}" data-view="${k}">${l}</button>`;
  root.innerHTML = `
    <div class="layout">
      <aside class="side">
        <div class="brand">&#9638; TaskFlow<small>Admin Panel</small></div>
        ${nav('dashboard', 'Dashboard')}${nav('users', 'Users')}${nav('projects', 'Projects')}
        <div class="spacer"></div>
        <a class="web-link" href="/">&larr; Web app</a>
        <div class="me">${esc(state.user.email)}</div>
        <button class="nav" id="logout">Logout</button>
      </aside>
      <main class="main" id="content"></main>
    </div>`;
  root.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { state.view = b.dataset.view; renderShell(); loadView(); }));
  $('#logout').onclick = logout;
}

function loadView() {
  const c = $('#content');
  c.innerHTML = '<div class="empty">Loading...</div>';
  return { dashboard: dashboard, users: users, projects: projects }[state.view]();
}

// ---------- dashboard ----------
async function dashboard() {
  try {
    const d = await api('/admin/stats');
    const t = d.totals;
    const stat = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
    const max = Math.max(1, ...Object.values(d.tasksByStatus));
    const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    $('#content').innerHTML = `
      <h2>Dashboard</h2>
      <div class="stats">${stat(t.users, 'Total users')}${stat(t.activeUsers, 'Active users')}${stat(t.admins, 'Admins')}${stat(t.projects, 'Projects')}${stat(t.tasks, 'Tasks')}${stat(t.comments, 'Comments')}</div>
      <div class="panel"><h3>Tasks by status</h3>
        ${Object.keys(names).map((k) => `<div class="bar-row"><span class="lbl">${names[k]}</span><div class="bar"><div style="width:${(d.tasksByStatus[k] / max) * 100}%"></div></div><b>${d.tasksByStatus[k]}</b></div>`).join('')}
      </div>
      <div class="two">
        <div class="panel"><h3>Recent users</h3>${d.recentUsers.map((u) => `<div class="list-row"><span>${esc(u.name)}<br><small>${esc(u.email)}</small></span><small>${fmt(u.created_at)}</small></div>`).join('')}</div>
        <div class="panel"><h3>Recent projects</h3>${d.recentProjects.length ? d.recentProjects.map((p) => `<div class="list-row"><span>${esc(p.name)}<br><small>by ${esc(p.owner_name)}</small></span><small>${fmt(p.created_at)}</small></div>`).join('') : '<div class="empty">Kono project nai</div>'}</div>
      </div>`;
  } catch (e) { toast(e.message, true); }
}

// ---------- shared list helpers ----------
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
    <span>Page ${d.page} / ${d.pages}</span>
    <button class="btn btn-light btn-sm" id="next" ${d.page >= d.pages ? 'disabled' : ''}>Next &rarr;</button></div>`;
}
function bindPager(kind, d) {
  $('#prev').onclick = () => { state.page[kind] = d.page - 1; loadView(); };
  $('#next').onclick = () => { state.page[kind] = d.page + 1; loadView(); };
}

// ---------- users ----------
async function users() {
  try {
    const d = await api(`/admin/users?q=${encodeURIComponent(state.q.users)}&page=${state.page.users}`);
    $('#content').innerHTML = `<h2>Users</h2>${toolbar('users', 'Name ba email diye search...')}
      <div class="table-wrap"><table>
        <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Projects</th><th>Tasks</th><th>Joined</th><th>Actions</th></tr>
        ${d.users.length ? d.users.map((u) => {
          const me = u.id === state.user.id;
          return `<tr>
            <td><b>${esc(u.name)}</b></td><td>${esc(u.email)}</td>
            <td><span class="pill ${u.role}">${u.role}</span></td>
            <td><span class="pill ${u.is_active ? 'ok' : 'off'}">${u.is_active ? 'Active' : 'Suspended'}</span></td>
            <td>${u.project_count}</td><td>${u.task_count}</td><td>${fmt(u.created_at)}</td>
            <td><div class="actions">${me ? '<small>(you)</small>' : `
              <button class="btn btn-light btn-sm" data-act="role" data-id="${u.id}" data-role="${u.role}">${u.role === 'admin' ? 'Make user' : 'Make admin'}</button>
              <button class="btn btn-light btn-sm" data-act="active" data-id="${u.id}" data-active="${u.is_active}">${u.is_active ? 'Suspend' : 'Activate'}</button>
              <button class="btn btn-light btn-sm" data-act="pw" data-id="${u.id}">Reset password</button>
              <button class="btn btn-danger btn-sm" data-act="del" data-id="${u.id}" data-name="${esc(u.name)}">Delete</button>`}</div></td></tr>`;
        }).join('') : '<tr><td colspan="8" class="empty">Kono user paoa jay nai</td></tr>'}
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
      const pw = prompt('Notun password (minimum 6 character):');
      if (!pw) return;
      await api(`/admin/users/${d.id}/reset-password`, 'POST', { new_password: pw });
      toast('Password reset hoyeche'); return;
    } else if (d.act === 'del') {
      if (!confirm(`"${d.name}" ke delete korbe? Tar nijer project, task ar comment gulo o delete hoye jabe.`)) return;
      await api('/admin/users/' + d.id, 'DELETE');
    }
    toast('Done'); users();
  } catch (e) { toast(e.message, true); }
}

// ---------- projects ----------
async function projects() {
  try {
    const d = await api(`/admin/projects?q=${encodeURIComponent(state.q.projects)}&page=${state.page.projects}`);
    $('#content').innerHTML = `<h2>Projects</h2>${toolbar('projects', 'Project name diye search...')}
      <div class="table-wrap"><table>
        <tr><th>Name</th><th>Owner</th><th>Members</th><th>Progress</th><th>Created</th><th>Actions</th></tr>
        ${d.projects.length ? d.projects.map((p) => {
          const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
          return `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.owner_name)}</td><td>${p.member_count}</td>
            <td><span class="progress"><div style="width:${pct}%"></div></span>${p.done_count}/${p.task_count}</td><td>${fmt(p.created_at)}</td>
            <td><div class="actions"><button class="btn btn-light btn-sm" data-view-p="${p.id}">View</button>
            <button class="btn btn-danger btn-sm" data-del-p="${p.id}" data-name="${esc(p.name)}">Delete</button></div></td></tr>`;
        }).join('') : '<tr><td colspan="6" class="empty">Kono project paoa jay nai</td></tr>'}
      </table></div>${pager('projects', d)}`;
    bindSearch('projects'); bindPager('projects', d);
    root.querySelectorAll('[data-view-p]').forEach((b) => (b.onclick = () => projectModal(b.dataset.viewP)));
    root.querySelectorAll('[data-del-p]').forEach((b) => (b.onclick = async () => {
      if (!confirm(`Project "${b.dataset.name}" ar tar sob task delete korbe?`)) return;
      try { await api('/admin/projects/' + b.dataset.delP, 'DELETE'); toast('Project delete hoyeche'); projects(); } catch (e) { toast(e.message, true); }
    }));
  } catch (e) { toast(e.message, true); }
}

async function projectModal(id) {
  try {
    const d = await api('/admin/projects/' + id);
    const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    $('#modalRoot').innerHTML = `<div class="overlay" id="ov"><div class="modal">
      <h3>${esc(d.project.name)}</h3>
      <p style="color:var(--muted)">${esc(d.project.description) || 'Kono description nai'}<br>Owner: <b>${esc(d.project.owner_name)}</b></p>
      <h4>Members (${d.members.length})</h4>
      <div>${d.members.map((m) => `<span class="pill user" style="margin:0 6px 6px 0">${esc(m.name)}${m.role === 'owner' ? ' (owner)' : ''}</span>`).join('')}</div>
      <h4>Tasks (${d.tasks.length})</h4>
      ${d.tasks.length ? d.tasks.map((t) => `<div class="list-row"><span>${esc(t.title)}<br><small>${esc(names[t.status])} &middot; ${esc(t.priority)}${t.assignee_name ? ' &middot; ' + esc(t.assignee_name) : ''}</small></span><small>${t.comment_count} comments</small></div>`).join('') : '<div class="empty">Kono task nai</div>'}
      <div class="modal-actions"><button class="btn btn-light" id="closeM">Close</button></div></div></div>`;
    const close = () => ($('#modalRoot').innerHTML = '');
    $('#closeM').onclick = close;
    $('#ov').onmousedown = (e) => { if (e.target.id === 'ov') close(); };
  } catch (e) { toast(e.message, true); }
}

// ---------- start ----------
function render() {
  if (!state.token || !state.user || state.user.role !== 'admin') return renderLogin();
  renderShell(); loadView();
}
render();
