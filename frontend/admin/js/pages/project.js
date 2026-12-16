// project.html?id=... - one project, tasks paginated
if (requireAdmin()) {
  renderShell('projects');
  const pid = getParams().get('id');
  if (!pid) location.replace('/admin/projects');
  const SIZES = [10, 20, 50];
  const DEF = { limit: 10, page: 1 };
  const q = pageState(DEF, SIZES);
  const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
  let seq = 0, shellDone = false;

  async function load() {
    const my = ++seq;
    try {
      const d = await api(`/admin/projects/${pid}` + qs({ page: q.page, limit: q.limit }));
      if (my !== seq) return;
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      if (!shellDone) {
        shellDone = true;
        document.title = d.project.name + ' — TaskFlow Admin';
        $('#content').innerHTML = `
          <a href="/admin/projects" class="back-link">&larr; All projects</a>
          <div class="main-head">
            <div class="user-cell"><span class="avatar-sm lg" style="background:${esc(d.project.color)}">${esc(initials(d.project.name))}</span><h2>${esc(d.project.name)}</h2></div>
            <button class="btn btn-danger" id="delProject">Delete project</button>
          </div>
          <div class="panel">
            <p class="muted-p">${esc(d.project.description) || 'No description'}</p>
            <p class="muted-p">Owner: <b>${esc(d.project.owner_name)}</b> &middot; Created ${fmt(d.project.created_at)} &middot; ${d.task_done}/${d.task_total} tasks done</p>
            <h4>Team Members (${d.members.length})</h4>
            <div class="chips">${d.members.map((m) => `<span class="pill user" title="${esc(m.email)}">${esc(m.name)}${m.role === 'owner' ? ' (Owner)' : ''}</span>`).join('')}</div>
          </div>
          <h3 class="sec-title">Tasks <span class="count-chip" id="taskTotal"></span></h3>
          <div id="list"></div><div id="pager"></div>`;
        $('#delProject').onclick = async () => {
          if (!confirm(`Delete project "${d.project.name}" and all its tasks?`)) return;
          try { await api('/admin/projects/' + pid, 'DELETE'); location.href = '/admin/projects'; } catch (e) { toast(e.message, true); }
        };
      }
      $('#taskTotal').textContent = d.task_total;
      $('#list').innerHTML = d.tasks.length ? `<div class="table-wrap"><table class="responsive-table">
        <thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th><th>Comments</th></tr></thead>
        <tbody>${d.tasks.map((t) => `<tr>
          <td data-label="Task"><b>${esc(t.title)}</b></td>
          <td data-label="Status">${esc(names[t.status] || t.status)}</td>
          <td data-label="Priority"><span class="pill prio-${esc(t.priority)}">${esc(t.priority)}</span></td>
          <td data-label="Assignee">${esc(t.assignee_name || '—')}</td>
          <td data-label="Due">${esc(t.due_date || '—')}</td>
          <td data-label="Comments">${t.comment_count}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No tasks in this project</div>';
      renderPager($('#pager'), { page: d.page, pages: d.pages, total: d.task_total, limit: d.limit }, {
        noun: 'tasks', limits: SIZES,
        onPage: (n) => { q.page = n; pushState(q, DEF); load(); $('#list').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
        onLimit: (n) => { q.limit = n; q.page = 1; pushState(q, DEF); load(); },
      });
    } catch (e) { toast(e.message, true); if (!shellDone) $('#content').innerHTML = `<div class="empty">${esc(e.message)}<br><br><a class="btn btn-light btn-sm" href="/admin/projects">&larr; Back</a></div>`; }
  }
  window.addEventListener('popstate', () => { Object.assign(q, pageState(DEF, SIZES)); load(); });
  if (pid) load();
}
