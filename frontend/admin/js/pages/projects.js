// projects.html
if (requireAdmin()) {
  renderShell('projects');
  const SIZES = [10, 20, 50, 100];
  const DEF = { limit: 20, page: 1, q: '' };
  const q = pageState(DEF, SIZES);
  let seq = 0;

  $('#content').innerHTML = `
    <div class="main-head"><h2>Project Oversight</h2></div>
    <div class="toolbar" id="toolbar"><input id="search" type="search" placeholder="Search by project name..." aria-label="Search projects" /></div>
    <div id="list"></div><div id="pager"></div>`;
  $('#search').value = q.q;

  async function load() {
    const my = ++seq;
    const list = $('#list');
    list.classList.add('loading');
    try {
      const d = await api('/admin/projects' + qs({ q: q.q, page: q.page, limit: q.limit }));
      if (my !== seq) return;
      list.classList.remove('loading');
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      list.innerHTML = `<div class="table-wrap"><table class="responsive-table">
        <thead><tr><th>Project Name</th><th>Owner</th><th>Members</th><th>Progress</th><th>Created</th><th>Actions</th></tr></thead>
        <tbody>${d.projects.length ? d.projects.map((p) => {
          const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
          return `<tr>
            <td data-label="Project"><div class="user-cell"><span class="avatar-sm" style="background:${esc(p.color || '#6366f1')}">${esc(initials(p.name))}</span><b>${esc(p.name)}</b></div></td>
            <td data-label="Owner">${esc(p.owner_name)}</td><td data-label="Members">${p.member_count}</td>
            <td data-label="Progress"><span class="progress"><div style="width:${pct}%"></div></span>${p.done_count}/${p.task_count} (${pct}%)</td><td data-label="Created">${fmt(p.created_at)}</td>
            <td data-label="Actions"><div class="actions"><a class="btn btn-light btn-sm" href="/admin/project?id=${esc(p.id)}">Inspect</a>
            <button class="btn btn-danger btn-sm" data-del-p="${esc(p.id)}" data-name="${esc(p.name)}">Delete</button></div></td></tr>`;
        }).join('') : '<tr class="empty-row"><td colspan="6" class="empty">No matching projects found</td></tr>'}</tbody>
      </table></div>`;
      $$('[data-del-p]', list).forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox(`Delete project "${b.dataset.name}" and all its tasks? This cannot be undone.`, { title: 'Delete project', okText: 'Delete' }))) return;
        try { await api('/admin/projects/' + b.dataset.delP, 'DELETE'); toast('Project deleted'); load(); } catch (e) { toast(e.message, true); }
      }));
      renderPager($('#pager'), d, { noun: 'projects', limits: SIZES, onPage: (n) => go({ page: n }, true), onLimit: (n) => go({ limit: n, page: 1 }) });
    } catch (e) { if (my === seq) { list.classList.remove('loading'); toast(e.message, true); } }
  }

  function go(patch, scroll) {
    Object.assign(q, patch);
    pushState(q, DEF);
    load();
    if (scroll) $('#toolbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#search').oninput = debounce((e) => go({ q: e.target.value.trim(), page: 1 }));
  window.addEventListener('popstate', () => { Object.assign(q, pageState(DEF, SIZES)); $('#search').value = q.q; load(); });
  load();
}
