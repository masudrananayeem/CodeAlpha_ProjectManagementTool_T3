/* TaskFlow - frontend (vanilla JS) */
const API = (window.TASKFLOW_API || '') + '/api';
const COLUMNS = [
  { key: 'todo', label: 'To Do' },
  { key: 'inprogress', label: 'In Progress' },
  { key: 'review', label: 'Review' },
  { key: 'done', label: 'Done' },
];

const state = {
  token: localStorage.getItem('tf_token'),
  user: JSON.parse(localStorage.getItem('tf_user') || 'null'),
  socket: null,
  project: null, // { project, members, tasks }
  openTaskId: null,
  pendingTask: null,
  seq: 0,
  notifications: [],
  unread: 0,
};

const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');

// ---------- utils ----------
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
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
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// ---------- auth ----------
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
    <div class="auth-wrap">
      <h1>TaskFlow</h1>
      <p class="sub">${isLogin ? 'Login kore project manage koro' : 'Notun account khulo'}</p>
      <form id="authForm">
        ${isLogin ? '' : '<label>Name</label><input name="name" required />'}
        <label>Email</label><input name="email" type="email" required />
        <label>Password</label><input name="password" type="password" minlength="6" required />
        <div class="error" id="authErr"></div>
        <button class="btn" type="submit">${isLogin ? 'Login' : 'Register'}</button>
      </form>
      <div class="switch">${isLogin
        ? 'Account nai? <a href="#/register">Register</a>'
        : 'Already account ache? <a href="#/login">Login</a>'}</div>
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

// ---------- socket ----------
function connectSocket() {
  if (state.socket || !state.token) return;
  if (typeof io === 'undefined') return; // socket library load hoy nai
  const s = io(window.TASKFLOW_API || undefined, { auth: { token: state.token } });
  state.socket = s;
  s.on('connect', () => { setLive(true); if (state.project) s.emit('project:join', state.project.project.id); });
  s.on('disconnect', () => setLive(false));
  s.on('notification', (n) => {
    state.notifications.unshift(n);
    state.unread++;
    renderNotifs();
    toast(n.message);
  });

  const isMine = (p) => p.by === state.user.id;
  // only react to events that belong to the project currently on screen
  const cur = () => (state.project ? state.project.project.id : null);
  const hasTask = (id) => !!state.project && state.project.tasks.some((t) => t.id === id);
  s.on('task:created', (p) => {
    if (!state.project || p.task.project_id !== cur()) return;
    if (!hasTask(p.task.id)) state.project.tasks.push(p.task);
    renderBoard();
  });
  s.on('task:updated', (p) => {
    if (!state.project || p.task.project_id !== cur()) return;
    const i = state.project.tasks.findIndex((t) => t.id === p.task.id);
    if (i >= 0) state.project.tasks[i] = p.task; else state.project.tasks.push(p.task);
    // positions may have shifted - refetch quietly for consistency when someone else moved a card
    if (!isMine(p)) refreshProject(true); else renderBoard();
    // refresh the detail view only if it is actually showing (don't wipe an open edit form)
    if (state.openTaskId === p.task.id && !isMine(p) && $('#commentList')) openTask(p.task.id, true);
  });
  s.on('task:deleted', (p) => {
    if (!hasTask(p.taskId)) return;
    state.project.tasks = state.project.tasks.filter((t) => t.id !== p.taskId);
    if (state.openTaskId === p.taskId) { closeModal(); if (!isMine(p)) toast('Ei task ta delete hoye geche'); }
    renderBoard();
  });
  s.on('comment:created', (p) => {
    if (!hasTask(p.taskId)) return;
    // the author already bumped the count locally when the POST returned
    if (!isMine(p)) {
      const t = state.project.tasks.find((x) => x.id === p.taskId);
      if (t) t.comment_count = (t.comment_count || 0) + 1;
      renderBoard();
      if (state.openTaskId === p.taskId) appendComment(p.comment);
    }
  });
  s.on('comment:deleted', (p) => {
    if (!hasTask(p.taskId)) return;
    if (!isMine(p)) {
      const t = state.project.tasks.find((x) => x.id === p.taskId);
      if (t) t.comment_count = Math.max(0, (t.comment_count || 1) - 1);
      renderBoard();
    }
    if (state.openTaskId === p.taskId) { const el = $(`[data-comment="${p.commentId}"]`); if (el) el.remove(); }
  });
  s.on('members:changed', () => { if (state.project) refreshProject(true); });
  s.on('project:updated', (p) => { if (state.project && p.project.id === cur()) refreshProject(true); });
  s.on('project:deleted', (p) => {
    if (!state.project || p.projectId !== cur() || isMine(p)) return;
    toast('Project ta delete kora hoyeche', true); location.hash = '#/projects';
  });
  s.on('project:removed', (p) => {
    if (!state.project || p.projectId !== cur()) return;
    toast('Tomake ei project theke remove kora hoyeche', true); location.hash = '#/projects';
  });
}
function setLive(on) {
  const d = $('#liveDot');
  if (d) { d.classList.toggle('on', on); $('#liveLabel').textContent = on ? 'Live' : 'Offline'; }
}

// ---------- notifications ----------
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
  if (!state.notifications.length) { list.innerHTML = '<div class="notif-empty">Kono notification nai</div>'; return; }
  list.innerHTML = state.notifications.map((n) => `
    <div class="notif-item ${n.is_read ? '' : 'unread'}" data-pid="${n.project_id || ''}" data-tid="${n.task_id || ''}">
      ${esc(n.message)}<small>${esc(fmtDate(n.created_at))}</small>
    </div>`).join('');
  list.querySelectorAll('.notif-item').forEach((el) => {
    el.onclick = () => {
      const pid = el.dataset.pid, tid = el.dataset.tid;
      $('#notifPanel').classList.add('hidden');
      if (pid) {
        const sameProject = state.project && state.project.project.id === Number(pid);
        if (sameProject) { if (tid) openTask(Number(tid)); return; }
        state.pendingTask = tid ? Number(tid) : null; // opened by renderProject once the board has loaded
        location.hash = '#/project/' + pid;
      }
    };
  });
}
$('#notifBtn').onclick = (e) => { e.stopPropagation(); $('#notifPanel').classList.toggle('hidden'); };
document.addEventListener('click', (e) => { if (!e.target.closest('.notif-wrap')) $('#notifPanel').classList.add('hidden'); });
$('#markRead').onclick = async () => {
  await api('/notifications/read', 'POST');
  state.notifications.forEach((n) => (n.is_read = 1)); state.unread = 0; renderNotifs();
};
$('#logoutBtn').onclick = logout;

// ---------- projects list ----------
async function renderProjects() {
  app.innerHTML = '<div class="container"><div class="page-head"><h2>My Projects</h2><button class="btn" id="newProject">+ New Project</button></div><div id="projGrid" class="grid"></div></div>';
  $('#newProject').onclick = () => projectModal();
  const seq = state.seq;
  try {
    const { projects } = await api('/projects');
    const g = $('#projGrid');
    if (seq !== state.seq || !g) return; // a newer render replaced this page while loading
    if (!projects.length) { g.outerHTML = '<div class="empty">Ekhono kono project nai. "New Project" e click koro.</div>'; return; }
    g.innerHTML = projects.map((p) => {
      const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
      return `<div class="project-card" data-id="${p.id}">
        <h3>${esc(p.name)}</h3><p>${esc(p.description)}</p>
        <div class="progress"><div style="width:${pct}%"></div></div>
        <div class="meta"><span>${p.done_count}/${p.task_count} tasks done</span><span>${p.member_count} member${p.member_count > 1 ? 's' : ''}</span></div>
      </div>`;
    }).join('');
    g.querySelectorAll('.project-card').forEach((c) => (c.onclick = () => (location.hash = '#/project/' + c.dataset.id)));
  } catch (e) { toast(e.message, true); }
}

function openModal(html, wide) {
  $('#modalRoot').innerHTML = `<div class="overlay" id="overlay"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`;
  $('#overlay').addEventListener('mousedown', (e) => { if (e.target.id === 'overlay') closeModal(); });
}
function closeModal() { $('#modalRoot').innerHTML = ''; state.openTaskId = null; }

function projectModal(existing) {
  openModal(`
    <h3>${existing ? 'Edit Project' : 'New Project'}</h3>
    <form id="pForm">
      <label>Project name</label><input name="name" required maxlength="80" value="${esc(existing ? existing.name : '')}" />
      <label>Description</label><textarea name="description">${esc(existing ? existing.description : '')}</textarea>
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="cancelP">Cancel</button>
        <button class="btn" type="submit">${existing ? 'Save' : 'Create'}</button>
      </div>
    </form>`);
  $('#cancelP').onclick = closeModal;
  $('#pForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      if (existing) { await api('/projects/' + existing.id, 'PUT', f); closeModal(); refreshProject(); }
      else { const d = await api('/projects', 'POST', f); closeModal(); location.hash = '#/project/' + d.project.id; }
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- board ----------
async function renderProject(id) {
  app.innerHTML = '<div class="container"><div class="empty">Loading...</div></div>';
  // switching straight from one project to another: stop listening to the old project's room
  if (state.socket && state.project && state.project.project.id !== id) {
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
  // user navigated elsewhere (or a newer render started) while this was loading
  if (seq !== state.seq || !state.token) return;
  state.project = data;
  const { project } = state.project;
  const isOwner = project.owner_id === state.user.id;
  app.innerHTML = `
    <div class="container">
      <div class="board-head">
        <div>
          <a href="#/projects">&larr; All projects</a>
          <h2 id="pTitle"></h2><p id="pDesc"></p>
          <span class="live-label"><span id="liveDot" class="live-dot"></span><span id="liveLabel">Connecting...</span></span>
        </div>
        <div>
          <div class="members" id="memberBar"></div>
          <div style="margin-top:10px;display:flex;gap:8px;justify-content:flex-end">
            <button class="btn btn-light btn-sm" id="manageMembers">Members</button>
            ${isOwner ? '<button class="btn btn-light btn-sm" id="editProject">Edit</button><button class="btn btn-danger btn-sm" id="delProject">Delete</button>' : ''}
          </div>
        </div>
      </div>
      <div class="board" id="board"></div>
    </div>`;
  renderHead();
  renderBoard();
  $('#manageMembers').onclick = membersModal;
  if (isOwner) {
    $('#editProject').onclick = () => projectModal(state.project.project);
    $('#delProject').onclick = async () => {
      if (!confirm('Ei project ar tar sob task delete hoye jabe. Sure?')) return;
      try { await api('/projects/' + project.id, 'DELETE'); location.hash = '#/projects'; } catch (e) { toast(e.message, true); }
    };
  }
  connectSocket();
  if (state.socket) { state.socket.emit('project:join', project.id); setLive(state.socket.connected); }
  if (state.pendingTask) { const tid = state.pendingTask; state.pendingTask = null; openTask(tid); }
}

function renderHead() {
  const { project, members } = state.project;
  $('#pTitle').textContent = project.name;
  $('#pDesc').textContent = project.description || '';
  $('#memberBar').innerHTML = members.map((m) => `<span class="avatar" title="${esc(m.name)} (${esc(m.email)})">${esc(initials(m.name))}</span>`).join('');
}

async function refreshProject(quiet) {
  if (!state.project) return;
  try {
    const d = await api('/projects/' + state.project.project.id);
    state.project = d;
    renderHead(); renderBoard();
  } catch (e) { if (!quiet) toast(e.message, true); }
}

function taskCard(t) {
  const now = new Date(); // local date (toISOString would use UTC and be off by a day near midnight)
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const overdue = t.due_date && t.due_date < today && t.status !== 'done';
  return `<div class="task-card p-${t.priority}" draggable="true" data-id="${t.id}">
    <div class="title">${esc(t.title)}</div>
    <div class="foot">
      <span>${t.due_date ? `<span class="due ${overdue ? 'overdue' : ''}">&#128197; ${esc(t.due_date)}</span>` : ''} ${t.comment_count ? `&#128172; ${t.comment_count}` : ''}</span>
      ${t.assignee_name ? `<span class="avatar sm" title="${esc(t.assignee_name)}">${esc(initials(t.assignee_name))}</span>` : '<span></span>'}
    </div>
  </div>`;
}

function renderBoard() {
  const board = $('#board');
  if (!board || !state.project) return;
  const tasks = state.project.tasks;
  board.innerHTML = COLUMNS.map((c) => {
    const list = tasks.filter((t) => t.status === c.key).sort((a, b) => a.position - b.position || a.id - b.id);
    return `<div class="column" data-status="${c.key}">
      <div class="col-head"><span>${c.label}</span><span class="count">${list.length}</span></div>
      <div class="cards">${list.map(taskCard).join('')}</div>
      <button class="add-task" data-status="${c.key}">+ Add task</button>
    </div>`;
  }).join('');

  board.querySelectorAll('.add-task').forEach((b) => (b.onclick = () => taskModal(null, b.dataset.status)));
  board.querySelectorAll('.task-card').forEach((c) => {
    c.onclick = () => openTask(Number(c.dataset.id));
    c.ondragstart = (e) => { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); };
    c.ondragend = () => c.classList.remove('dragging');
  });
  board.querySelectorAll('.column').forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('drag-over'); };
    col.ondragleave = (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over'); };
    col.ondrop = async (e) => {
      e.preventDefault(); col.classList.remove('drag-over');
      const id = Number(e.dataTransfer.getData('text/plain'));
      const task = state.project.tasks.find((t) => t.id === id);
      if (!task) return;
      const status = col.dataset.status;
      // compute drop position among cards
      const cards = [...col.querySelectorAll('.task-card')].filter((c) => Number(c.dataset.id) !== id);
      let pos = cards.length;
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { pos = i; break; }
      }
      try {
        await api('/tasks/' + id, 'PUT', { status, position: pos });
        await refreshProject(true);
      } catch (err) { toast(err.message, true); }
    };
  });
}

// ---------- task modal (create / edit) ----------
function memberOptions(selected) {
  return '<option value="">Unassigned</option>' + state.project.members.map((m) => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
}

function taskModal(task, status) {
  openModal(`
    <h3>${task ? 'Edit Task' : 'New Task'}</h3>
    <form id="tForm">
      <label>Title</label><input name="title" required maxlength="150" value="${esc(task ? task.title : '')}" />
      <label>Description</label><textarea name="description">${esc(task ? task.description : '')}</textarea>
      <div class="row2">
        <div><label>Status</label><select name="status">${COLUMNS.map((c) => `<option value="${c.key}" ${(task ? task.status : status) === c.key ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
        <div><label>Priority</label><select name="priority">${['low', 'medium', 'high'].map((p) => `<option value="${p}" ${(task ? task.priority : 'medium') === p ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}</select></div>
      </div>
      <div class="row2">
        <div><label>Assign to</label><select name="assignee_id">${memberOptions(task ? task.assignee_id : null)}</select></div>
        <div><label>Due date</label><input type="date" name="due_date" value="${esc(task && task.due_date ? task.due_date : '')}" /></div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="cancelT">Cancel</button>
        <button class="btn" type="submit">${task ? 'Save' : 'Create'}</button>
      </div>
    </form>`);
  $('#cancelT').onclick = () => (task ? openTask(task.id) : closeModal());
  $('#tForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.assignee_id = f.assignee_id ? Number(f.assignee_id) : null;
    f.due_date = f.due_date || null;
    try {
      if (task) await api('/tasks/' + task.id, 'PUT', f);
      else await api('/projects/' + state.project.project.id + '/tasks', 'POST', f);
      closeModal();
      await refreshProject(true);
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- task detail with comments ----------
function commentHTML(c) {
  const canDelete = c.user_id === state.user.id || state.project.project.owner_id === state.user.id;
  return `<div class="comment" data-comment="${c.id}">
    <div class="who"><span>${esc(c.user_name)} <span class="when">${esc(fmtDate(c.created_at))}</span></span>
    ${canDelete ? `<button class="link-btn" data-del="${c.id}">delete</button>` : ''}</div>
    <div class="body">${esc(c.body)}</div></div>`;
}
function bindCommentDelete(root) {
  root.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      try { await api('/comments/' + b.dataset.del, 'DELETE'); const el = b.closest('.comment'); if (el) el.remove(); await refreshProject(true); }
      catch (e) { toast(e.message, true); }
    };
  });
}
function appendComment(c) {
  const box = $('#commentList');
  if (!box || box.querySelector(`[data-comment="${c.id}"]`)) return;
  const empty = $('#noComments'); if (empty) empty.remove();
  box.insertAdjacentHTML('beforeend', commentHTML(c));
  bindCommentDelete(box);
  box.scrollTop = box.scrollHeight;
}

async function openTask(id, silent) {
  let data;
  try { data = await api('/tasks/' + id); } catch (e) { if (!silent) toast(e.message, true); return; }
  const { task, comments } = data;
  state.openTaskId = id;
  const col = COLUMNS.find((c) => c.key === task.status);
  openModal(`
    <div class="task-layout">
      <div>
        <h3>${esc(task.title)}</h3>
        <p style="white-space:pre-wrap;color:#374151">${esc(task.description) || '<span style="color:#9ca3af">Kono description nai</span>'}</p>
        <div class="row2" style="font-size:14px;margin-top:14px">
          <div><b>Status:</b> ${esc(col ? col.label : task.status)}</div>
          <div><b>Priority:</b> ${esc(task.priority)}</div>
          <div><b>Assignee:</b> ${esc(task.assignee_name || 'Unassigned')}</div>
          <div><b>Due:</b> ${esc(task.due_date || '-')}</div>
          <div><b>Created by:</b> ${esc(task.creator_name)}</div>
        </div>
        <div class="modal-actions" style="justify-content:flex-start">
          <button class="btn btn-light btn-sm" id="editTask">Edit</button>
          <button class="btn btn-danger btn-sm" id="delTask">Delete</button>
          <button class="btn btn-light btn-sm" id="closeTask">Close</button>
        </div>
      </div>
      <div>
        <h3>Comments</h3>
        <div class="comments" id="commentList">${comments.length ? comments.map(commentHTML).join('') : '<div id="noComments" class="empty" style="padding:14px 0">Kono comment nai</div>'}</div>
        <form class="comment-form" id="cForm">
          <textarea name="body" placeholder="Comment likho..." required></textarea>
          <button class="btn btn-sm" type="submit">Send</button>
        </form>
      </div>
    </div>`, true);
  const list = $('#commentList');
  list.scrollTop = list.scrollHeight;
  bindCommentDelete(list);
  $('#closeTask').onclick = closeModal;
  $('#editTask').onclick = () => taskModal(task);
  $('#delTask').onclick = async () => {
    if (!confirm('Task ta delete korbe?')) return;
    try { await api('/tasks/' + id, 'DELETE'); closeModal(); await refreshProject(true); } catch (e) { toast(e.message, true); }
  };
  $('#cForm').onsubmit = async (e) => {
    e.preventDefault();
    const ta = e.target.body;
    try {
      const d = await api('/tasks/' + id + '/comments', 'POST', { body: ta.value });
      ta.value = '';
      appendComment(d.comment);
      const t = state.project.tasks.find((x) => x.id === id); if (t) t.comment_count = (t.comment_count || 0) + 1;
      renderBoard();
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- members ----------
function membersModal() {
  const { project, members } = state.project;
  const isOwner = project.owner_id === state.user.id;
  openModal(`
    <h3>Project Members</h3>
    <div>${members.map((m) => `<div class="member-row"><span><b>${esc(m.name)}</b> <small style="color:#6b7280">${esc(m.email)} ${m.role === 'owner' ? '(owner)' : ''}</small></span>
      ${isOwner && m.role !== 'owner' ? `<button class="btn btn-danger btn-sm" data-rm="${m.id}">Remove</button>` : ''}</div>`).join('')}</div>
    ${isOwner ? `<form id="mForm"><label>Add member by email</label><input type="email" name="email" placeholder="friend@example.com" required />
      <div class="modal-actions"><button type="button" class="btn btn-light" id="closeM">Close</button><button class="btn" type="submit">Add</button></div></form>`
      : '<div class="modal-actions"><button type="button" class="btn btn-light" id="closeM">Close</button></div>'}`);
  $('#closeM').onclick = closeModal;
  document.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
    try { await api(`/projects/${project.id}/members/${b.dataset.rm}`, 'DELETE'); await refreshProject(true); membersModal(); } catch (e) { toast(e.message, true); }
  }));
  const f = $('#mForm');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/projects/${project.id}/members`, 'POST', { email: f.email.value }); await refreshProject(true); membersModal(); toast('Member add hoyeche'); }
    catch (err) { toast(err.message, true); }
  };
}

// ---------- router ----------
function render() {
  state.seq++; // invalidates any async page load still in flight
  const hash = location.hash || '#/';
  const loggedIn = !!state.token && !!state.user;
  $('#topbar').classList.toggle('hidden', !loggedIn);
  closeModal();
  if (!loggedIn) {
    if (hash.startsWith('#/register')) return renderAuth('register');
    return renderAuth('login');
  }
  $('#userName').textContent = state.user.name;
  $('#adminLink').classList.toggle('hidden', state.user.role !== 'admin');
  connectSocket();
  loadNotifs();
  const m = hash.match(/^#\/project\/(\d+)/);
  if (m) return renderProject(Number(m[1]));
  if (state.socket && state.project) { state.socket.emit('project:leave', state.project.project.id); }
  state.project = null;
  if (hash.startsWith('#/login') || hash.startsWith('#/register') || hash === '#/' || hash === '') location.hash = '#/projects';
  return renderProjects();
}
window.addEventListener('hashchange', render);
render();
