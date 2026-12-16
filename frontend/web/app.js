/* TaskFlow - Collaborative Project Management (Vanilla JS, MongoDB-ready) */
const API = (window.TASKFLOW_API || '') + '/api';
const COLUMNS = [
  { key: 'todo', label: 'To Do', color: '#64748b' },
  { key: 'inprogress', label: 'In Progress', color: '#3b82f6' },
  { key: 'review', label: 'Review', color: '#f59e0b' },
  { key: 'done', label: 'Done', color: '#10b981' },
];
const PROJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6'];

const state = {
  token: localStorage.getItem('tf_token'),
  user: (() => { try { return JSON.parse(localStorage.getItem('tf_user') || 'null'); } catch { return null; } })(),
  theme: localStorage.getItem('tf_theme') || 'light',
  socket: null,
  projectsCache: [],
  projectFilter: { search: '', role: 'all' },
  project: null, // { project, members, tasks, activity }
  onlineUserIds: [],
  filters: { search: '', priority: '', assignee: '' },
  showActivity: true,
  openTaskId: null,
  pendingTask: null,
  seq: 0,
  notifications: [],
  unread: 0,
};

const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');

// ---------- Theme ----------
function applyTheme(t) {
  state.theme = t;
  localStorage.setItem('tf_theme', t);
  document.documentElement.setAttribute('data-theme', t);
  const icon = $('#themeIcon');
  if (icon) {
    icon.innerHTML = t === 'dark'
      ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }
}
applyTheme(state.theme);
$('#themeToggle').onclick = () => applyTheme(state.theme === 'dark' ? 'light' : 'dark');

// ---------- Utils ----------
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(typeof s === 'string' && !s.includes('T') ? s.replace(' ', 'T') + 'Z' : s);
  return isNaN(d) ? s : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
function toast(msg, isErr) {
  const t = document.createElement('div');
  t.className = 'toast' + (isErr ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

async function api(path, method = 'GET', body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (res.status === 401 && state.token) { logout(); throw new Error(data.error || 'Session expired'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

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

// ---------- Socket.io Realtime ----------
function connectSocket() {
  if (state.socket || !state.token) return;
  if (typeof io === 'undefined') return;
  const s = io(window.TASKFLOW_API || undefined, { auth: { token: state.token } });
  state.socket = s;
  s.on('connect', () => { setLive(true); if (state.project) s.emit('project:join', state.project.project.id); });
  s.on('disconnect', () => setLive(false));
  s.on('notification', (n) => {
    state.notifications.unshift(n);
    state.unread++;
    renderNotifs();
    updateMyTasksCount();
    toast(n.message);
  });

  const isMine = (p) => p && String(p.by) === String(state.user.id);
  const cur = () => (state.project ? String(state.project.project.id) : null);
  const hasTask = (id) => !!state.project && state.project.tasks.some((t) => String(t.id) === String(id));

  const pushActivity = (act) => {
    if (!act || !state.project) return;
    state.project.activity = [act, ...(state.project.activity || [])].slice(0, 30);
    renderActivity();
  };

  s.on('presence:update', (p) => {
    if (state.project && String(p.projectId) === cur()) {
      state.onlineUserIds = (p.onlineUserIds || []).map(String);
      renderHead();
    }
  });
  s.on('task:created', (p) => {
    if (!state.project || String(p.task.project_id) !== cur()) return;
    if (!hasTask(p.task.id)) state.project.tasks.push(p.task);
    pushActivity(p.activity);
    renderBoard();
    updateMyTasksCount();
  });
  s.on('task:updated', (p) => {
    if (!state.project || String(p.task.project_id) !== cur()) return;
    const i = state.project.tasks.findIndex((t) => String(t.id) === String(p.task.id));
    if (i >= 0) state.project.tasks[i] = p.task; else state.project.tasks.push(p.task);
    pushActivity(p.activity);
    if (!isMine(p)) refreshProject(true); else renderBoard();
    updateMyTasksCount();
    if (String(state.openTaskId) === String(p.task.id) && !isMine(p) && $('#commentList')) openTask(p.task.id, true);
  });
  s.on('task:deleted', (p) => {
    if (!hasTask(p.taskId)) return;
    state.project.tasks = state.project.tasks.filter((t) => String(t.id) !== String(p.taskId));
    pushActivity(p.activity);
    if (String(state.openTaskId) === String(p.taskId)) { closeModal(); if (!isMine(p)) toast('This task was deleted'); }
    renderBoard();
    updateMyTasksCount();
  });
  s.on('comment:created', (p) => {
    if (!hasTask(p.taskId)) return;
    if (!isMine(p)) {
      const t = state.project.tasks.find((x) => String(x.id) === String(p.taskId));
      if (t) t.comment_count = (t.comment_count || 0) + 1;
      renderBoard();
      if (String(state.openTaskId) === String(p.taskId)) appendComment(p.comment);
    }
  });
  s.on('comment:deleted', (p) => {
    if (!hasTask(p.taskId)) return;
    if (!isMine(p)) {
      const t = state.project.tasks.find((x) => String(x.id) === String(p.taskId));
      if (t) t.comment_count = Math.max(0, (t.comment_count || 1) - 1);
      renderBoard();
    }
    if (String(state.openTaskId) === String(p.taskId)) { const el = $(`[data-comment="${p.commentId}"]`); if (el) el.remove(); syncCommentCount(); }
  });
  s.on('members:changed', (p) => { if (state.project) { pushActivity(p.activity); refreshProject(true); } });
  s.on('project:updated', (p) => { if (state.project && String(p.project.id) === cur()) { pushActivity(p.activity); refreshProject(true); } });
  s.on('project:deleted', (p) => {
    if (!state.project || String(p.projectId) !== cur() || isMine(p)) return;
    toast('This project was deleted by its owner', true); location.hash = '#/projects';
  });
  s.on('project:removed', (p) => {
    if (!state.project || String(p.projectId) !== cur()) return;
    toast('You were removed from this project', true); location.hash = '#/projects';
  });
}

function setLive(on) {
  const d = $('#liveDot');
  if (d) { d.classList.toggle('on', on); $('#liveLabel').textContent = on ? 'Live Sync' : 'Offline'; }
}

// ---------- Notifications ----------
async function loadNotifs() {
  try {
    const d = await api('/notifications');
    state.notifications = d.notifications; state.unread = d.unread;
    renderNotifs();
  } catch (e) { /* ignore */ }
}
function renderNotifs() {
  const badge = $('#notifBadge');
  badge.textContent = state.unread;
  badge.classList.toggle('hidden', !state.unread);
  const list = $('#notifList');
  if (!state.notifications.length) { list.innerHTML = '<div class="notif-empty">No notifications yet</div>'; return; }
  list.innerHTML = state.notifications.map((n) => `
    <div class="notif-item ${n.is_read ? '' : 'unread'}" data-nid="${esc(n.id)}" data-pid="${esc(n.project_id || '')}" data-tid="${esc(n.task_id || '')}">
      ${esc(n.message)}<small>${esc(fmtDate(n.created_at))}</small>
    </div>`).join('');
  list.querySelectorAll('.notif-item').forEach((el) => {
    el.onclick = async () => {
      const nid = el.dataset.nid, pid = el.dataset.pid, tid = el.dataset.tid;
      $('#notifPanel').classList.add('hidden');
      const item = state.notifications.find((x) => String(x.id) === nid);
      if (item && !item.is_read) {
        item.is_read = 1;
        state.unread = Math.max(0, state.unread - 1);
        renderNotifs();
        api(`/notifications/${nid}/read`, 'POST').catch(() => {});
      }
      if (pid) {
        const sameProject = state.project && String(state.project.project.id) === pid;
        if (sameProject) { if (tid) openTask(tid); return; }
        state.pendingTask = tid || null;
        location.hash = '#/project/' + pid;
      }
    };
  });
}
$('#notifBtn').onclick = (e) => { e.stopPropagation(); $('#notifPanel').classList.toggle('hidden'); };
document.addEventListener('click', (e) => { if (!e.target.closest('.notif-wrap')) $('#notifPanel').classList.add('hidden'); });
$('#markRead').onclick = async () => {
  try {
    await api('/notifications/read', 'POST');
    state.notifications.forEach((n) => (n.is_read = 1)); state.unread = 0; renderNotifs();
  } catch (e) { toast(e.message, true); }
};
$('#clearNotifs').onclick = async () => {
  try {
    await api('/notifications', 'DELETE');
    state.notifications = []; state.unread = 0; renderNotifs();
  } catch (e) { toast(e.message, true); }
};
$('#logoutBtn').onclick = logout;
$('#profileBtn').onclick = profileModal;

async function updateMyTasksCount() {
  try {
    const { tasks } = await api('/tasks/mine/list');
    const openCount = tasks.filter((t) => t.status !== 'done').length;
    const pill = $('#myTasksCount');
    if (pill) {
      pill.textContent = openCount;
      pill.classList.toggle('hidden', openCount === 0);
    }
  } catch (e) { /* ignore */ }
}

// ---------- Profile & Account Settings Modal ----------
function profileModal() {
  openModal(`
    <h3>Account Settings</h3>
    <p style="color:var(--muted);font-size:13.5px;margin-top:0">${esc(state.user.email)} &middot; Role: <b>${esc(state.user.role)}</b></p>
    <form id="profForm">
      <label>Display Name</label>
      <input name="name" required maxlength="80" value="${esc(state.user.name)}" />
      <div class="modal-actions" style="margin-top:12px">
        <button class="btn btn-sm" type="submit">Update Name</button>
      </div>
    </form>
    <hr style="border:0;border-top:1px solid var(--border);margin:18px 0" />
    <h4 style="margin:0 0 6px;font-size:15px">Change Password</h4>
    <form id="pwForm">
      <label>Current Password</label><input type="password" name="current_password" required />
      <label>New Password</label><input type="password" name="new_password" minlength="6" required />
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="closeProf">Close</button>
        <button class="btn" type="submit">Change Password</button>
      </div>
    </form>`);
  $('#closeProf').onclick = closeModal;
  $('#profForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api('/auth/me', 'PUT', { name: e.target.name.value });
      state.user = d.user;
      localStorage.setItem('tf_user', JSON.stringify(d.user));
      $('#userName').textContent = d.user.name;
      $('#userAvatar').textContent = initials(d.user.name);
      toast('Profile updated');
    } catch (err) { toast(err.message, true); }
  };
  $('#pwForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/auth/password', 'PUT', Object.fromEntries(new FormData(e.target)));
      toast('Password changed successfully');
      closeModal();
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- Projects Dashboard ----------
function renderProjectCards() {
  const g = $('#projGrid');
  if (!g) return;
  const { search, role } = state.projectFilter;
  const list = state.projectsCache.filter((p) => {
    const isOwn = String(p.owner_id) === String(state.user.id);
    if (role === 'owned' && !isOwn) return false;
    if (role === 'shared' && isOwn) return false;
    if (search && !`${p.name} ${p.description || ''}`.toLowerCase().includes(search)) return false;
    return true;
  });
  if (!list.length) {
    g.innerHTML = `<div class="empty" style="grid-column:1/-1">${state.projectsCache.length ? 'No projects match your filter.' : 'No projects yet. Click <b>+ New Project</b> to create your first board.'}</div>`;
    return;
  }
  g.innerHTML = list.map((p) => {
    const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
    const isOwn = String(p.owner_id) === String(state.user.id);
    const col = p.color || '#6366f1';
    return `<div class="project-card" style="--proj-color:${esc(col)}" data-id="${esc(p.id)}">
      <div>
        <div class="project-card-top">
          <div class="project-title-wrap">
            <span class="project-badge-icon" style="background:${esc(col)}">${esc(initials(p.name))}</span>
            <h3>${esc(p.name)}</h3>
          </div>
          <span class="role-tag ${isOwn ? 'owner' : ''}">${isOwn ? 'Owner' : 'Member'}</span>
        </div>
        <p>${esc(p.description || 'No description provided.')}</p>
      </div>
      <div>
        <div class="progress"><div style="width:${pct}%"></div></div>
        <div class="meta"><span>${p.done_count}/${p.task_count} tasks (${pct}%)</span><span>${p.member_count} member${p.member_count > 1 ? 's' : ''}</span></div>
      </div>
    </div>`;
  }).join('');
  g.querySelectorAll('.project-card').forEach((c) => (c.onclick = () => (location.hash = '#/project/' + c.dataset.id)));
}

async function renderProjects() {
  state.projectFilter = { search: '', role: 'all' };
  const firstName = (state.user.name || 'there').split(' ')[0];
  app.innerHTML = `
    <div class="container">
      <div class="hero-banner">
        <div>
          <h2>Welcome back, ${esc(firstName)}</h2>
          <p>Organize team boards, track milestones, and ship faster in real time.</p>
        </div>
        <button class="btn" id="newProject">+ New Project</button>
      </div>
      <div id="kpiStrip" class="kpi-grid"></div>
      <div class="proj-toolbar">
        <input id="projSearch" placeholder="Search projects..." />
        <div class="proj-tabs" id="projTabs">
          <button class="proj-tab active" data-role="all">All</button>
          <button class="proj-tab" data-role="owned">Owned by me</button>
          <button class="proj-tab" data-role="shared">Shared with me</button>
        </div>
      </div>
      <div id="projGrid" class="grid"><div class="empty" style="grid-column:1/-1">Loading projects...</div></div>
    </div>`;
  $('#newProject').onclick = () => projectModal();
  $('#projSearch').oninput = (e) => { state.projectFilter.search = e.target.value.toLowerCase(); renderProjectCards(); };
  $('#projTabs').querySelectorAll('.proj-tab').forEach((btn) => {
    btn.onclick = () => {
      state.projectFilter.role = btn.dataset.role;
      $('#projTabs').querySelectorAll('.proj-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderProjectCards();
    };
  });

  const seq = state.seq;
  try {
    const [{ projects }, { tasks: myTasks }] = await Promise.all([api('/projects'), api('/tasks/mine/list')]);
    if (seq !== state.seq || !$('#projGrid')) return;
    state.projectsCache = projects;

    const totalTasks = projects.reduce((acc, p) => acc + p.task_count, 0);
    const doneTasks = projects.reduce((acc, p) => acc + p.done_count, 0);
    const myOpen = myTasks.filter((t) => t.status !== 'done').length;
    const rate = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

    $('#kpiStrip').innerHTML = `
      <div class="kpi-card">
        <span class="kpi-icon indigo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>
        <div class="kpi-info"><span>Active Projects</span><b>${projects.length}</b></div>
      </div>
      <div class="kpi-card">
        <span class="kpi-icon amber"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></span>
        <div class="kpi-info"><span>My Open Tasks</span><b>${myOpen}</b></div>
      </div>
      <div class="kpi-card">
        <span class="kpi-icon emerald"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></span>
        <div class="kpi-info"><span>Completed Tasks</span><b>${doneTasks} / ${totalTasks}</b></div>
      </div>
      <div class="kpi-card">
        <span class="kpi-icon sky"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg></span>
        <div class="kpi-info"><span>Completion Rate</span><b>${rate}%</b></div>
      </div>`;
    renderProjectCards();
  } catch (e) { toast(e.message, true); }
}

// ---------- My Tasks Across All Projects ----------
async function renderMyTasks() {
  app.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h2>My Assigned Tasks</h2>
          <p class="page-sub">All tasks assigned to you across every workspace project.</p>
        </div>
      </div>
      <div id="myTasksBody"><div class="empty">Loading your tasks...</div></div>
    </div>`;
  const seq = state.seq;
  try {
    const { tasks } = await api('/tasks/mine/list');
    if (seq !== state.seq) return;
    const body = $('#myTasksBody');
    if (!tasks.length) {
      body.innerHTML = '<div class="empty">You have no assigned tasks right now.</div>';
      return;
    }
    const statusMap = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    body.innerHTML = `<div class="task-table-wrap"><table class="task-table">
      <thead><tr><th>Task</th><th>Project</th><th>Status</th><th>Priority</th><th>Checklist</th><th>Due Date</th></tr></thead>
      <tbody>
        ${tasks.map((t) => {
          const overdue = t.due_date && t.due_date < today && t.status !== 'done';
          return `<tr style="cursor:pointer" data-pid="${esc(t.project_id)}" data-tid="${esc(t.id)}">
            <td><b>${esc(t.title)}</b></td>
            <td><span class="proj-pill"><span class="board-dot" style="background:${esc(t.project_color || '#6366f1')}"></span>${esc(t.project_name)}</span></td>
            <td>${esc(statusMap[t.status] || t.status)}</td>
            <td><span class="prio-badge ${t.priority}">${esc(t.priority)}</span></td>
            <td>${t.subtask_total ? `${t.subtask_done}/${t.subtask_total}` : '-'}</td>
            <td style="${overdue ? 'color:var(--danger);font-weight:700' : ''}">${esc(t.due_date || '-')}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table></div>`;
    body.querySelectorAll('tr[data-tid]').forEach((tr) => {
      tr.onclick = () => {
        state.pendingTask = tr.dataset.tid;
        location.hash = '#/project/' + tr.dataset.pid;
      };
    });
  } catch (e) { toast(e.message, true); }
}

function openModal(html, wide) {
  $('#modalRoot').innerHTML = `<div class="overlay" id="overlay"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`;
  $('#overlay').addEventListener('mousedown', (e) => { if (e.target.id === 'overlay') closeModal(); });
}
function closeModal() { $('#modalRoot').innerHTML = ''; state.openTaskId = null; }

function projectModal(existing) {
  let selectedColor = (existing && existing.color) || PROJECT_COLORS[0];
  openModal(`
    <h3>${existing ? 'Project Settings' : 'Create New Project'}</h3>
    <form id="pForm">
      <label>Project Name</label>
      <input name="name" required maxlength="80" placeholder="e.g. Website Launch Q4" value="${esc(existing ? existing.name : '')}" />
      <label>Description</label>
      <textarea name="description" placeholder="What is this project about?">${esc(existing ? existing.description : '')}</textarea>
      <label>Theme Color</label>
      <div class="swatches" id="colorSwatches">
        ${PROJECT_COLORS.map((c) => `<button type="button" class="swatch ${c === selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="cancelP">Cancel</button>
        <button class="btn" type="submit">${existing ? 'Save Changes' : 'Create Project'}</button>
      </div>
    </form>`);
  $('#cancelP').onclick = closeModal;
  document.querySelectorAll('#colorSwatches .swatch').forEach((btn) => {
    btn.onclick = () => {
      selectedColor = btn.dataset.color;
      document.querySelectorAll('#colorSwatches .swatch').forEach((s) => s.classList.remove('selected'));
      btn.classList.add('selected');
    };
  });
  $('#pForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.color = selectedColor;
    try {
      if (existing) { await api('/projects/' + existing.id, 'PUT', f); closeModal(); refreshProject(); }
      else { const d = await api('/projects', 'POST', f); closeModal(); location.hash = '#/project/' + d.project.id; }
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- Kanban Board ----------
async function renderProject(id) {
  app.innerHTML = '<div class="container"><div class="empty">Loading project board...</div></div>';
  if (state.socket && state.project && String(state.project.project.id) !== String(id)) {
    state.socket.emit('project:leave', state.project.project.id);
  }
  const seq = state.seq;
  let data;
  try {
    data = await api('/projects/' + id);
  } catch (e) {
    if (seq !== state.seq) return;
    state.pendingTask = null; toast(e.message, true); location.hash = '#/projects'; return;
  }
  if (seq !== state.seq || !state.token) return;
  state.project = data;
  state.filters = { search: '', priority: '', assignee: '' };
  const { project } = state.project;
  const isOwner = String(project.owner_id) === String(state.user.id);

  app.innerHTML = `
    <div class="container">
      <div class="board-head">
        <div>
          <a href="#/projects" class="back-link">&larr; Back to Projects</a>
          <div class="board-title-row">
            <span class="board-dot" id="pDot" style="background:${esc(project.color || '#6366f1')}"></span>
            <h2 id="pTitle"></h2>
            <span class="live-label"><span id="liveDot" class="live-dot"></span><span id="liveLabel">Connecting...</span></span>
          </div>
          <p id="pDesc"></p>
        </div>
        <div class="board-right">
          <div class="members" id="memberBar"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
            <button class="btn btn-light btn-sm" id="toggleActivity">${state.showActivity ? 'Hide Activity' : 'Show Activity'}</button>
            <button class="btn btn-light btn-sm" id="manageMembers">Team (${data.members.length})</button>
            ${isOwner
              ? '<button class="btn btn-light btn-sm" id="editProject">Settings</button><button class="btn btn-danger btn-sm" id="delProject">Delete</button>'
              : '<button class="btn btn-light btn-sm" id="leaveProject">Leave Project</button>'}
          </div>
        </div>
      </div>

      <div class="filter-bar">
        <input id="fSearch" placeholder="Search tasks or #tags..." />
        <select id="fPriority">
          <option value="">All Priorities</option>
          <option value="high">High Priority</option>
          <option value="medium">Medium Priority</option>
          <option value="low">Low Priority</option>
        </select>
        <select id="fAssignee">
          <option value="">All Assignees</option>
          <option value="unassigned">Unassigned</option>
          ${data.members.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}
        </select>
        <button class="btn btn-light btn-sm" id="fReset">Reset</button>
        <div class="filter-spacer"></div>
        <button class="btn btn-sm" id="quickAddTask">+ New Task</button>
      </div>

      <div class="board-shell ${state.showActivity ? 'with-activity' : ''}" id="boardShell">
        <div class="board" id="board"></div>
        <aside class="activity-panel ${state.showActivity ? '' : 'hidden'}" id="activityPanel">
          <h4>Recent Activity</h4>
          <div id="activityList"></div>
        </aside>
      </div>
    </div>`;

  renderHead();
  renderBoard();
  renderActivity();

  $('#fSearch').oninput = (e) => { state.filters.search = e.target.value.toLowerCase(); renderBoard(); };
  $('#fPriority').onchange = (e) => { state.filters.priority = e.target.value; renderBoard(); };
  $('#fAssignee').onchange = (e) => { state.filters.assignee = e.target.value; renderBoard(); };
  $('#fReset').onclick = () => {
    state.filters = { search: '', priority: '', assignee: '' };
    $('#fSearch').value = ''; $('#fPriority').value = ''; $('#fAssignee').value = '';
    renderBoard();
  };
  $('#quickAddTask').onclick = () => taskModal(null, 'todo');

  $('#toggleActivity').onclick = () => {
    state.showActivity = !state.showActivity;
    $('#activityPanel').classList.toggle('hidden', !state.showActivity);
    $('#boardShell').classList.toggle('with-activity', state.showActivity);
    $('#toggleActivity').textContent = state.showActivity ? 'Hide Activity' : 'Show Activity';
  };

  $('#manageMembers').onclick = membersModal;
  if (isOwner) {
    $('#editProject').onclick = () => projectModal(state.project.project);
    $('#delProject').onclick = async () => {
      if (!confirm('Delete this project and all its tasks permanently?')) return;
      try { await api('/projects/' + project.id, 'DELETE'); location.hash = '#/projects'; } catch (e) { toast(e.message, true); }
    };
  } else {
    $('#leaveProject').onclick = async () => {
      if (!confirm('Leave this project? You will lose access to its board.')) return;
      try { await api(`/projects/${project.id}/leave`, 'POST'); toast('You left the project'); location.hash = '#/projects'; } catch (e) { toast(e.message, true); }
    };
  }

  connectSocket();
  if (state.socket) { state.socket.emit('project:join', project.id); setLive(state.socket.connected); }
  if (state.pendingTask) { const tid = state.pendingTask; state.pendingTask = null; openTask(tid); }
}

function renderHead() {
  if (!state.project) return;
  const { project, members } = state.project;
  $('#pTitle').textContent = project.name;
  $('#pDesc').textContent = project.description || '';
  if ($('#pDot')) $('#pDot').style.background = project.color || '#6366f1';
  if ($('#manageMembers')) $('#manageMembers').textContent = `Team (${members.length})`;
  $('#memberBar').innerHTML = members.map((m) => {
    const online = state.onlineUserIds.includes(String(m.id)) || String(m.id) === String(state.user.id);
    return `<span class="avatar-wrap" title="${esc(m.name)} (${esc(m.email)})${online ? ' - Online' : ''}">
      <span class="avatar">${esc(initials(m.name))}</span>
      ${online ? '<span class="online-dot"></span>' : ''}
    </span>`;
  }).join('');
}

function renderActivity() {
  const box = $('#activityList');
  if (!box || !state.project) return;
  const items = state.project.activity || [];
  if (!items.length) {
    box.innerHTML = '<div style="color:var(--muted);font-size:13px">No activity recorded yet.</div>';
    return;
  }
  box.innerHTML = items.map((a) => `
    <div class="act-item">
      <b>${esc(a.user_name || 'System')}</b> ${esc(a.action)}
      <small>${esc(fmtDate(a.created_at))}</small>
    </div>`).join('');
}

function renderAssigneeFilter() {
  const sel = $('#fAssignee');
  if (!sel || !state.project) return;
  const prev = state.filters.assignee;
  sel.innerHTML = `<option value="">All Assignees</option><option value="unassigned">Unassigned</option>` +
    state.project.members.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : '';
  state.filters.assignee = sel.value;
}

async function refreshProject(quiet) {
  if (!state.project) return;
  try {
    const d = await api('/projects/' + state.project.project.id);
    state.project = d;
    renderHead(); renderAssigneeFilter(); renderBoard(); renderActivity();
  } catch (e) { if (!quiet) toast(e.message, true); }
}

function taskCard(t) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const overdue = t.due_date && t.due_date < today && t.status !== 'done';
  const tags = (t.tags || '').split(',').map((s) => s.trim()).filter(Boolean);
  const hasChecklist = t.subtask_total > 0;
  const allChecked = hasChecklist && t.subtask_done === t.subtask_total;

  return `<div class="task-card p-${t.priority}" draggable="true" data-id="${esc(t.id)}">
    <div class="task-tags">
      <span class="prio-badge ${t.priority}">${esc(t.priority)}</span>
      ${tags.map((tag) => `<span class="tag-chip">#${esc(tag)}</span>`).join('')}
    </div>
    <div class="title">${esc(t.title)}</div>
    <div class="foot">
      <span class="foot-meta">
        ${t.due_date ? `<span class="due ${overdue ? 'overdue' : ''}">&#128197; ${esc(t.due_date)}</span>` : ''}
        ${hasChecklist ? `<span class="subtask-pill ${allChecked ? 'done' : ''}">&#9745; ${t.subtask_done}/${t.subtask_total}</span>` : ''}
        ${t.comment_count ? `<span>&#128172; ${t.comment_count}</span>` : ''}
      </span>
      ${t.assignee_name ? `<span class="avatar sm" title="${esc(t.assignee_name)}">${esc(initials(t.assignee_name))}</span>` : '<span></span>'}
    </div>
  </div>`;
}

function matchesFilter(t) {
  const { search, priority, assignee } = state.filters;
  if (priority && t.priority !== priority) return false;
  if (assignee === 'unassigned' && t.assignee_id !== null) return false;
  if (assignee && assignee !== 'unassigned' && String(t.assignee_id) !== String(assignee)) return false;
  if (search) {
    const hay = `${t.title} ${t.description || ''} ${t.tags || ''}`.toLowerCase();
    if (!hay.includes(search)) return false;
  }
  return true;
}

function renderBoard() {
  const board = $('#board');
  if (!board || !state.project) return;
  const tasks = state.project.tasks.filter(matchesFilter);
  board.innerHTML = COLUMNS.map((c) => {
    const list = tasks.filter((t) => t.status === c.key).sort((a, b) => a.position - b.position);
    return `<div class="column" data-status="${c.key}">
      <div class="col-head">
        <span class="col-title"><span class="col-dot" style="background:${c.color}"></span>${c.label}</span>
        <span class="count">${list.length}</span>
      </div>
      <div class="cards">${list.map(taskCard).join('')}</div>
      <button class="add-task" data-status="${c.key}">+ Add task</button>
    </div>`;
  }).join('');

  board.querySelectorAll('.add-task').forEach((b) => (b.onclick = () => taskModal(null, b.dataset.status)));
  board.querySelectorAll('.task-card').forEach((c) => {
    c.onclick = () => openTask(c.dataset.id);
    c.ondragstart = (e) => { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); };
    c.ondragend = () => c.classList.remove('dragging');
  });
  board.querySelectorAll('.column').forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('drag-over'); };
    col.ondragleave = (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over'); };
    col.ondrop = async (e) => {
      e.preventDefault(); col.classList.remove('drag-over');
      const id = e.dataTransfer.getData('text/plain');
      const task = state.project.tasks.find((t) => String(t.id) === String(id));
      if (!task) return;
      const status = col.dataset.status;
      const cards = [...col.querySelectorAll('.task-card')].filter((c) => String(c.dataset.id) !== String(id));
      let pos = cards.length;
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { pos = i; break; }
      }
      try {
        await api('/tasks/' + id, 'PUT', { status, position: pos });
        await refreshProject(true);
        updateMyTasksCount();
      } catch (err) { toast(err.message, true); }
    };
  });
}

// ---------- Task Create / Edit Modal ----------
function memberOptions(selected) {
  return '<option value="">Unassigned</option>' + state.project.members.map((m) => `<option value="${esc(m.id)}" ${String(m.id) === String(selected) ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
}

function taskModal(task, status) {
  openModal(`
    <h3>${task ? 'Edit Task' : 'Create New Task'}</h3>
    <form id="tForm">
      <label>Title</label>
      <input name="title" required maxlength="150" placeholder="e.g. Design landing page hero" value="${esc(task ? task.title : '')}" />
      <label>Description</label>
      <textarea name="description" placeholder="Add acceptance criteria, links, or notes...">${esc(task ? task.description : '')}</textarea>
      <div class="row2">
        <div><label>Column / Status</label><select name="status">${COLUMNS.map((c) => `<option value="${c.key}" ${(task ? task.status : status) === c.key ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
        <div><label>Priority</label><select name="priority">${['low', 'medium', 'high'].map((p) => `<option value="${p}" ${(task ? task.priority : 'medium') === p ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}</select></div>
      </div>
      <div class="row2">
        <div><label>Assignee</label><select name="assignee_id">${memberOptions(task ? task.assignee_id : null)}</select></div>
        <div><label>Due Date</label><input type="date" name="due_date" value="${esc(task && task.due_date ? task.due_date : '')}" /></div>
      </div>
      <label>Labels / Tags (comma-separated)</label>
      <input name="tags" placeholder="e.g. frontend, bug, v2" value="${esc(task && task.tags ? task.tags : '')}" />
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="cancelT">Cancel</button>
        <button class="btn" type="submit">${task ? 'Save Changes' : 'Create Task'}</button>
      </div>
    </form>`);
  $('#cancelT').onclick = () => (task ? openTask(task.id) : closeModal());
  $('#tForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.assignee_id = f.assignee_id || null;
    f.due_date = f.due_date || null;
    try {
      if (task) {
        await api('/tasks/' + task.id, 'PUT', f);
        await refreshProject(true);
        updateMyTasksCount();
        openTask(task.id);
      } else {
        await api('/projects/' + state.project.project.id + '/tasks', 'POST', f);
        closeModal();
        await refreshProject(true);
        updateMyTasksCount();
      }
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- Task Detail Modal (Subtasks + Comments) ----------
function commentHTML(c) {
  const canDelete = String(c.user_id) === String(state.user.id) || String(state.project.project.owner_id) === String(state.user.id);
  return `<div class="comment" data-comment="${esc(c.id)}">
    <div class="who"><span>${esc(c.user_name)} <span class="when">${esc(fmtDate(c.created_at))}</span></span>
    ${canDelete ? `<button class="link-btn danger-link" data-del="${esc(c.id)}">Delete</button>` : ''}</div>
    <div class="body">${esc(c.body)}</div></div>`;
}
function bindCommentDelete(root) {
  root.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      try { await api('/comments/' + b.dataset.del, 'DELETE'); const el = b.closest('.comment'); if (el) el.remove(); syncCommentCount(); await refreshProject(true); }
      catch (e) { toast(e.message, true); }
    };
  });
}
function syncCommentCount() {
  const el = $('#commentCount');
  const box = $('#commentList');
  if (el && box) el.textContent = box.querySelectorAll('.comment').length;
}
function appendComment(c) {
  const box = $('#commentList');
  if (!box || box.querySelector(`[data-comment="${c.id}"]`)) return;
  const empty = $('#noComments'); if (empty) empty.remove();
  box.insertAdjacentHTML('beforeend', commentHTML(c));
  bindCommentDelete(box);
  syncCommentCount();
  box.scrollTop = box.scrollHeight;
}

async function openTask(id, silent) {
  const prevCommentDraft = silent && $('#cForm textarea') ? $('#cForm textarea').value : '';
  const prevSubDraft = silent && $('#subForm input') ? $('#subForm input').value : '';
  let data;
  try { data = await api('/tasks/' + id); } catch (e) { if (!silent) toast(e.message, true); return; }
  const { task, comments, subtasks = [] } = data;
  state.openTaskId = id;
  const col = COLUMNS.find((c) => c.key === task.status);
  const tags = (task.tags || '').split(',').map((s) => s.trim()).filter(Boolean);
  const doneSubs = subtasks.filter((s) => s.is_done).length;

  openModal(`
    <div class="task-layout">
      <div>
        <div class="task-tags" style="margin-bottom:8px">
          <span class="prio-badge ${task.priority}">${esc(task.priority)}</span>
          ${tags.map((tag) => `<span class="tag-chip">#${esc(tag)}</span>`).join('')}
        </div>
        <h3>${esc(task.title)}</h3>
        <p style="white-space:pre-wrap;color:var(--text-secondary);font-size:14px;line-height:1.5">${esc(task.description) || '<span style="color:var(--muted)">No description added.</span>'}</p>
        <div class="row2" style="font-size:13.5px;margin-top:14px;background:var(--bg-subtle);padding:12px;border-radius:10px">
          <div><b>Status:</b> ${esc(col ? col.label : task.status)}</div>
          <div><b>Assignee:</b> ${esc(task.assignee_name || 'Unassigned')}</div>
          <div><b>Due Date:</b> ${esc(task.due_date || 'None')}</div>
          <div><b>Created by:</b> ${esc(task.creator_name)}</div>
        </div>

        <div class="checklist-box">
          <div class="checklist-head">
            <span>Checklist (${doneSubs}/${subtasks.length})</span>
          </div>
          <div id="subtaskList">
            ${subtasks.map((s) => `
              <div class="subtask-row ${s.is_done ? 'checked' : ''}" data-sub="${esc(s.id)}">
                <label class="subtask-left" style="margin:0;font-weight:500">
                  <input type="checkbox" ${s.is_done ? 'checked' : ''} data-toggle-sub="${esc(s.id)}" />
                  <span>${esc(s.title)}</span>
                </label>
                <button type="button" class="link-btn danger-link" data-del-sub="${esc(s.id)}">&times;</button>
              </div>`).join('')}
          </div>
          <form class="subtask-form" id="subForm">
            <input name="title" placeholder="Add a checklist item..." required maxlength="200" />
            <button class="btn btn-light btn-sm" type="submit">Add</button>
          </form>
        </div>

        <div class="modal-actions" style="justify-content:flex-start">
          <button class="btn btn-light btn-sm" id="editTask">Edit Task</button>
          <button class="btn btn-danger btn-sm" id="delTask">Delete</button>
          <button class="btn btn-light btn-sm" id="closeTask">Close</button>
        </div>
      </div>

      <div>
        <h3>Comments (<span id="commentCount">${comments.length}</span>)</h3>
        <div class="comments" id="commentList">${comments.length ? comments.map(commentHTML).join('') : '<div id="noComments" class="empty" style="padding:18px 0">No comments yet. Start the discussion!</div>'}</div>
        <form class="comment-form" id="cForm">
          <textarea name="body" placeholder="Write a comment..." required></textarea>
          <button class="btn btn-sm" type="submit">Send</button>
        </form>
      </div>
    </div>`, true);

  const list = $('#commentList');
  list.scrollTop = list.scrollHeight;
  if (prevCommentDraft && $('#cForm textarea')) $('#cForm textarea').value = prevCommentDraft;
  if (prevSubDraft && $('#subForm input')) $('#subForm input').value = prevSubDraft;
  bindCommentDelete(list);

  document.querySelectorAll('[data-toggle-sub]').forEach((cb) => {
    cb.onchange = async () => {
      try {
        await api(`/tasks/${id}/subtasks/${cb.dataset.toggleSub}`, 'PATCH', { is_done: cb.checked });
        await refreshProject(true);
        openTask(id, true);
      } catch (e) { toast(e.message, true); }
    };
  });
  document.querySelectorAll('[data-del-sub]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/tasks/${id}/subtasks/${btn.dataset.delSub}`, 'DELETE');
        await refreshProject(true);
        openTask(id, true);
      } catch (e) { toast(e.message, true); }
    };
  });
  $('#subForm').onsubmit = async (e) => {
    e.preventDefault();
    const inp = e.target.title;
    try {
      await api(`/tasks/${id}/subtasks`, 'POST', { title: inp.value });
      inp.value = '';
      await refreshProject(true);
      openTask(id, true);
    } catch (e) { toast(e.message, true); }
  };

  $('#closeTask').onclick = closeModal;
  $('#editTask').onclick = () => taskModal(task);
  $('#delTask').onclick = async () => {
    if (!confirm('Delete this task permanently?')) return;
    try { await api('/tasks/' + id, 'DELETE'); closeModal(); await refreshProject(true); updateMyTasksCount(); } catch (e) { toast(e.message, true); }
  };
  $('#cForm').onsubmit = async (e) => {
    e.preventDefault();
    const ta = e.target.body;
    try {
      const d = await api('/tasks/' + id + '/comments', 'POST', { body: ta.value });
      ta.value = '';
      appendComment(d.comment);
      const t = state.project.tasks.find((x) => String(x.id) === String(id)); if (t) t.comment_count = (t.comment_count || 0) + 1;
      renderBoard();
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- Members Modal ----------
function membersModal() {
  const { project, members } = state.project;
  const isOwner = String(project.owner_id) === String(state.user.id);
  openModal(`
    <h3>Project Team (${members.length})</h3>
    <div>${members.map((m) => `<div class="member-row">
      <span><b>${esc(m.name)}</b> <small style="color:var(--muted)">${esc(m.email)} ${m.role === 'owner' ? '(Owner)' : ''}</small></span>
      ${isOwner && m.role !== 'owner' ? `<button class="btn btn-danger btn-xs" data-rm="${esc(m.id)}">Remove</button>` : ''}
    </div>`).join('')}</div>
    ${isOwner ? `<form id="mForm"><label>Invite Member by Email</label><input type="email" name="email" placeholder="colleague@example.com" required />
      <div class="modal-actions"><button type="button" class="btn btn-light" id="closeM">Close</button><button class="btn" type="submit">Invite</button></div></form>`
      : '<div class="modal-actions"><button type="button" class="btn btn-light" id="closeM">Close</button></div>'}`);
  $('#closeM').onclick = closeModal;
  document.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
    try { await api(`/projects/${project.id}/members/${b.dataset.rm}`, 'DELETE'); await refreshProject(true); membersModal(); } catch (e) { toast(e.message, true); }
  }));
  const f = $('#mForm');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/projects/${project.id}/members`, 'POST', { email: f.email.value }); await refreshProject(true); membersModal(); toast('Member invited'); }
    catch (err) { toast(err.message, true); }
  };
}

// ---------- Router ----------
function render() {
  state.seq++;
  const hash = location.hash || '#/';
  const loggedIn = !!state.token && !!state.user;
  $('#topbar').classList.toggle('hidden', !loggedIn);
  closeModal();
  if (!loggedIn) {
    if (hash.startsWith('#/register')) return renderAuth('register');
    return renderAuth('login');
  }
  $('#userName').textContent = state.user.name;
  $('#userAvatar').textContent = initials(state.user.name);
  $('#adminLink').classList.toggle('hidden', state.user.role !== 'admin');

  document.querySelectorAll('.nav-item').forEach((el) => {
    const target = el.dataset.nav;
    el.classList.toggle('active', (target === 'my-tasks' && hash.startsWith('#/my-tasks')) || (target === 'projects' && !hash.startsWith('#/my-tasks')));
  });

  connectSocket();
  loadNotifs();
  updateMyTasksCount();

  if (hash.startsWith('#/my-tasks')) {
    if (state.socket && state.project) state.socket.emit('project:leave', state.project.project.id);
    state.project = null;
    return renderMyTasks();
  }
  const m = hash.match(/^#\/project\/([^/?#]+)/);
  if (m) return renderProject(m[1]);
  if (state.socket && state.project) state.socket.emit('project:leave', state.project.project.id);
  state.project = null;
  if (hash.startsWith('#/login') || hash.startsWith('#/register') || hash === '#/' || hash === '') location.hash = '#/projects';
  return renderProjects();
}
window.addEventListener('hashchange', render);
render();

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#overlay')) closeModal(); });
