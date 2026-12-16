// ---------- Socket.io (shob page e notification; board page e extra event) ----------
function connectSocket() {
  if (state.socket) return state.socket;
  if (!state.token || typeof io === 'undefined') return null;
  const s = io(window.TASKFLOW_API || undefined, { auth: { token: state.token } });
  state.socket = s;
  s.on('notification', (n) => {
    state.notifications.unshift(n);
    state.notifications = state.notifications.slice(0, 8);
    state.unread++;
    renderNotifs();
    updateMyTasksCount();
    toast(n.message);
    window.dispatchEvent(new CustomEvent('tf:notification', { detail: n }));
  });
  return s;
}

function setLive(on) {
  const d = $('#liveDot');
  if (d) { d.classList.toggle('on', on); $('#liveLabel').textContent = on ? 'Live Sync' : 'Offline'; }
}

// Board page er realtime event gulo
function bindBoardSocket(s) {
  const isMine = (p) => p && String(p.by) === String(state.user.id);
  const cur = () => (state.project ? String(state.project.project.id) : null);
  const hasTask = (id) => !!state.project && state.project.tasks.some((t) => String(t.id) === String(id));
  const pushActivity = (act) => {
    if (!act || !state.project) return;
    state.project.activity = [act, ...(state.project.activity || [])].slice(0, 30);
    renderActivity();
  };

  s.on('connect', () => { setLive(true); if (state.project) s.emit('project:join', state.project.project.id); });
  s.on('disconnect', () => setLive(false));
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
    toast('This project was deleted by its owner', true);
    setTimeout(() => (location.href = '/projects'), 1200);
  });
  s.on('project:removed', (p) => {
    if (!state.project || String(p.projectId) !== cur()) return;
    toast('You were removed from this project', true);
    setTimeout(() => (location.href = '/projects'), 1200);
  });
  if (s.connected) { setLive(true); if (state.project) s.emit('project:join', state.project.project.id); }
}
