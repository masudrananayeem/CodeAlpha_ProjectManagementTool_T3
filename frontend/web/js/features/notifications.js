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
