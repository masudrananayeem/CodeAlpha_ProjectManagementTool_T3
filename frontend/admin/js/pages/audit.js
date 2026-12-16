// audit.html - who did what (admin actions)
if (requireAdmin()) {
  renderShell('audit');
  const SIZES = [20, 50, 100];
  const DEF = { limit: 20, page: 1, q: '' };
  const q = pageState(DEF, SIZES);
  let seq = 0;
  $('#content').innerHTML = `<div class="main-head"><h2>Audit Log</h2></div>
    <div class="toolbar" id="toolbar"><input id="search" type="search" placeholder="Search action, target or admin..." aria-label="Search audit log" /></div>
    <div id="list"></div><div id="pager"></div>`;
  $('#search').value = q.q;
  async function load() {
    const my = ++seq; const list = $('#list'); list.classList.add('loading');
    try {
      const d = await api('/admin/audit' + qs({ q: q.q, page: q.page, limit: q.limit }));
      if (my !== seq) return;
      list.classList.remove('loading');
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      list.innerHTML = `<div class="table-wrap"><table class="responsive-table"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th></tr></thead>
        <tbody>${d.logs.length ? d.logs.map((l) => `<tr>
          <td data-label="When">${new Date(l.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td>
          <td data-label="Admin">${esc(l.admin_name)}</td><td data-label="Action">${esc(l.action)}</td>
          <td data-label="Target"><span class="pill user">${esc(l.target_type)}</span> ${esc(l.target_label)}</td></tr>`).join('') : '<tr class="empty-row"><td colspan="4" class="empty">No actions recorded yet</td></tr>'}</tbody></table></div>`;
      renderPager($('#pager'), d, { noun: 'entries', limits: SIZES, onPage: (n) => go({ page: n }, true), onLimit: (n) => go({ limit: n, page: 1 }) });
    } catch (e) { if (my === seq) { list.classList.remove('loading'); toast(e.message, true); } }
  }
  function go(patch, scroll) { Object.assign(q, patch); pushState(q, DEF); load(); if (scroll) $('#toolbar').scrollIntoView({ behavior: 'smooth' }); }
  $('#search').oninput = debounce((e) => go({ q: e.target.value.trim(), page: 1 }));
  window.addEventListener('popstate', () => { Object.assign(q, pageState(DEF, SIZES)); $('#search').value = q.q; load(); });
  load();
}
