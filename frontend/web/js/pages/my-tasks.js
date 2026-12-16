// my-tasks.html - tasks assigned to me (server-side filter + pagination)
if (requireLogin()) {
  initLayout('my-tasks');
  const PAGE_SIZES = [10, 20, 50];
  const q = {
    page: intParam('page', 1), limit: intParam('limit', 10),
    q: getParams().get('q') || '', status: getParams().get('status') || 'open', priority: getParams().get('priority') || '',
  };
  if (!PAGE_SIZES.includes(q.limit)) q.limit = 10;
  const statusMap = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
  let seq = 0;

  function syncInputs() {
    $('#tSearch').value = q.q; $('#tStatus').value = q.status; $('#tPriority').value = q.priority;
  }
  syncInputs();

  async function load() {
    const my = ++seq;
    const body = $('#myTasksBody');
    body.classList.add('loading');
    try {
      const d = await api('/tasks/mine/list' + qs({ page: q.page, limit: q.limit, q: q.q, status: q.status === 'all' ? '' : q.status, priority: q.priority }));
      if (my !== seq) return;
      body.classList.remove('loading');
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      if (!d.tasks.length) {
        const filtered = q.q || q.priority || q.status !== 'open';
        body.innerHTML = `<div class="empty">${filtered ? 'No tasks match your filters.' : 'You have no open tasks right now.'}</div>`;
        $('#tPager').innerHTML = '';
        return;
      }
      const today = todayStr();
      body.innerHTML = `<div class="task-table-wrap"><table class="task-table responsive-table">
        <thead><tr><th>Task</th><th>Project</th><th>Status</th><th>Priority</th><th>Checklist</th><th>Due Date</th></tr></thead>
        <tbody>${d.tasks.map((t) => {
          const overdue = t.due_date && t.due_date < today && t.status !== 'done';
          const href = '/project' + qs({ id: t.project_id, task: t.id });
          return `<tr class="row-link" data-href="${esc(href)}">
            <td data-label="Task"><a class="row-title" href="${esc(href)}"><b>${esc(t.title)}</b></a></td>
            <td data-label="Project"><span class="proj-pill"><span class="board-dot" style="background:${esc(t.project_color || '#6366f1')}"></span>${esc(t.project_name)}</span></td>
            <td data-label="Status">${esc(statusMap[t.status] || t.status)}</td>
            <td data-label="Priority"><span class="prio-badge ${esc(t.priority)}">${esc(t.priority)}</span></td>
            <td data-label="Checklist">${t.subtask_total ? `${t.subtask_done}/${t.subtask_total}` : '-'}</td>
            <td data-label="Due Date" style="${overdue ? 'color:var(--danger);font-weight:700' : ''}">${esc(t.due_date || '-')}</td>
          </tr>`;
        }).join('')}</tbody></table></div>`;
      $$('tr.row-link', body).forEach((tr) => { tr.onclick = (e) => { if (!e.target.closest('a')) location.href = tr.dataset.href; }; });
      renderPager($('#tPager'), d, { noun: 'tasks', limits: PAGE_SIZES, onPage: (n) => go({ page: n }, true), onLimit: (n) => go({ limit: n, page: 1 }) });
    } catch (e) { if (my === seq) { body.classList.remove('loading'); body.innerHTML = `<div class="empty">${esc(e.message)}</div>`; } }
  }

  function go(patch, scroll) {
    Object.assign(q, patch);
    setParams({ page: q.page > 1 ? q.page : '', limit: q.limit !== 10 ? q.limit : '', q: q.q, status: q.status !== 'open' ? q.status : '', priority: q.priority });
    load();
    if (scroll) $('#tToolbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('#tSearch').oninput = debounce((e) => go({ q: e.target.value.trim(), page: 1 }), 300);
  $('#tStatus').onchange = (e) => go({ status: e.target.value, page: 1 });
  $('#tPriority').onchange = (e) => go({ priority: e.target.value, page: 1 });
  window.addEventListener('popstate', () => {
    q.page = intParam('page', 1); q.limit = intParam('limit', 10); q.q = getParams().get('q') || '';
    q.status = getParams().get('status') || 'open'; q.priority = getParams().get('priority') || '';
    syncInputs(); load();
  });
  load();
}
