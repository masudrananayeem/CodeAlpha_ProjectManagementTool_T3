// ---------- Notifications (dropdown + shared click handler) ----------
async function loadNotifs() {
  try {
    const d = await api('/notifications?limit=8');
    state.notifications = d.notifications; state.unread = d.unread;
    renderNotifs();
  } catch (e) { /* ignore */ }
}

// Notification e click korle read mark kore related project/task e niye jai
function openNotification(n) {
  if (!n.is_read) {
    n.is_read = 1;
    state.unread = Math.max(0, state.unread - 1);
    renderNotifs();
    api(`/notifications/${n.id}/read`, 'POST').catch(() => {});
  }
  if (n.project_id) {
    const target = '/project' + qs({ id: n.project_id, task: n.task_id || '' });
    const sameBoard = location.pathname === '/project' && getParams().get('id') === String(n.project_id);
    if (sameBoard && n.task_id && typeof openTask === 'function') { setParams({ task: n.task_id }, false); openTask(n.task_id); return; }
    location.href = target;
  }
}

function renderNotifs() {
  const badge = $('#notifBadge');
  if (!badge) return;
  badge.textContent = state.unread > 99 ? '99+' : state.unread;
  badge.classList.toggle('hidden', !state.unread);
  const list = $('#notifList');
  if (!state.notifications.length) { list.innerHTML = '<div class="notif-empty">No notifications yet</div>'; return; }
  list.innerHTML = state.notifications.map((n) => `
    <div class="notif-item ${n.is_read ? '' : 'unread'}" data-nid="${esc(n.id)}">
      ${esc(n.message)}<small>${esc(fmtDate(n.created_at))}</small>
    </div>`).join('');
  $$('.notif-item', list).forEach((el) => {
    el.onclick = () => {
      $('#notifPanel').classList.add('hidden');
      const n = state.notifications.find((x) => String(x.id) === el.dataset.nid);
      if (n) openNotification(n);
    };
  });
}

function initNotifications() {
  $('#notifBtn').onclick = (e) => { e.stopPropagation(); $('#notifPanel').classList.toggle('hidden'); };
  document.addEventListener('click', (e) => { if (!e.target.closest('.notif-wrap')) $('#notifPanel').classList.add('hidden'); });
  $('#markRead').onclick = async () => {
    try {
      await api('/notifications/read', 'POST');
      state.notifications.forEach((n) => (n.is_read = 1)); state.unread = 0; renderNotifs();
      window.dispatchEvent(new CustomEvent('tf:notifications-changed'));
    } catch (e) { toast(e.message, true); }
  };
  $('#clearNotifs').onclick = async () => {
    try {
      await api('/notifications', 'DELETE');
      state.notifications = []; state.unread = 0; renderNotifs();
      window.dispatchEvent(new CustomEvent('tf:notifications-changed'));
    } catch (e) { toast(e.message, true); }
  };
  loadNotifs();
}

// Navbar er "My Tasks" pill (halka count endpoint, puro list na)
async function updateMyTasksCount() {
  try {
    const { open } = await api('/tasks/mine/count');
    $$('[data-count]').forEach((pill) => { pill.textContent = open; pill.classList.toggle('hidden', open === 0); });
  } catch (e) { /* ignore */ }
}
