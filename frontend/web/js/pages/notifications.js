// notifications.html - full paginated notification list
if (requireLogin()) {
  initLayout('notifications');
  const PAGE_SIZES = [20, 50];
  const q = { page: intParam('page', 1), limit: intParam('limit', 20), filter: getParams().get('filter') === 'unread' ? 'unread' : 'all' };
  if (!PAGE_SIZES.includes(q.limit)) q.limit = 20;
  let seq = 0, items = [];

  $$('#nFilter .proj-tab').forEach((b) => b.classList.toggle('active', b.dataset.filter === q.filter));

  async function load() {
    const my = ++seq;
    const box = $('#nList');
    box.classList.add('loading');
    try {
      const d = await api('/notifications' + qs({ page: q.page, limit: q.limit, filter: q.filter === 'unread' ? 'unread' : '' }));
      if (my !== seq) return;
      box.classList.remove('loading');
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      items = d.notifications;
      state.unread = d.unread; renderNotifs();
      if (!items.length) {
        box.innerHTML = `<div class="empty">${q.filter === 'unread' ? 'No unread notifications.' : 'No notifications yet.'}</div>`;
        $('#nPager').innerHTML = '';
        return;
      }
      box.innerHTML = `<div class="notif-page-list">${items.map((n) => `
        <div class="notif-row ${n.is_read ? '' : 'unread'} ${n.project_id ? 'clickable' : ''}" data-nid="${esc(n.id)}">
          <span class="notif-dot"></span>
          <div><div class="notif-msg">${esc(n.message)}</div><small>${esc(fmtDate(n.created_at))}</small></div>
        </div>`).join('')}</div>`;
      $$('.notif-row', box).forEach((el) => {
        el.onclick = () => { const n = items.find((x) => String(x.id) === el.dataset.nid); if (n) openNotification(n); };
      });
      renderPager($('#nPager'), d, { noun: 'notifications', limits: PAGE_SIZES, onPage: (n) => go({ page: n }, true), onLimit: (n) => go({ limit: n, page: 1 }) });
    } catch (e) { if (my === seq) { box.classList.remove('loading'); box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; } }
  }

  function go(patch, scroll) {
    Object.assign(q, patch);
    setParams({ page: q.page > 1 ? q.page : '', limit: q.limit !== 20 ? q.limit : '', filter: q.filter === 'unread' ? 'unread' : '' });
    load();
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $$('#nFilter .proj-tab').forEach((btn) => {
    btn.onclick = () => { $$('#nFilter .proj-tab').forEach((b) => b.classList.toggle('active', b === btn)); go({ filter: btn.dataset.filter, page: 1 }); };
  });
  $('#nMarkAll').onclick = async () => { try { await api('/notifications/read', 'POST'); load(); } catch (e) { toast(e.message, true); } };
  $('#nClear').onclick = async () => {
    if (!(await confirmBox('All your notifications will be deleted.', { title: 'Clear notifications', okText: 'Clear all' }))) return;
    try { await api('/notifications', 'DELETE'); go({ page: 1 }); } catch (e) { toast(e.message, true); }
  };
  // live notification ashle / dropdown theke mark read korle list refresh
  window.addEventListener('tf:notification', () => { if (q.page === 1) load(); });
  window.addEventListener('tf:notifications-changed', load);
  window.addEventListener('popstate', () => {
    q.page = intParam('page', 1); q.limit = intParam('limit', 20); q.filter = getParams().get('filter') === 'unread' ? 'unread' : 'all';
    $$('#nFilter .proj-tab').forEach((b) => b.classList.toggle('active', b.dataset.filter === q.filter));
    load();
  });
  load();
}
