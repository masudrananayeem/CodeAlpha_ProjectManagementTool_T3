// project.html?id=... - full control over one project (edit, owner, members, tasks, comments)
if (requireAdmin()) {
  renderShell('projects');
  const pid = getParams().get('id');
  if (!pid) location.replace('/admin/projects');
  const SIZES = [10, 20, 50];
  const DEF = { limit: 10, page: 1 };
  const q = pageState(DEF, SIZES);
  const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6'];
  const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
  let seq = 0, shellDone = false, cur = null;

  function header(d) {
    document.title = d.project.name + ' — TaskFlow Admin';
    $('#head').innerHTML = `
      <div class="main-head">
        <div class="user-cell"><span class="avatar-sm lg" style="background:${esc(d.project.color)}">${esc(initials(d.project.name))}</span><h2>${esc(d.project.name)}</h2></div>
        <div class="actions"><button class="btn btn-light" id="editProject">Edit project</button><button class="btn btn-danger" id="delProject">Delete project</button></div>
      </div>
      <div class="panel">
        <p class="muted-p">${esc(d.project.description) || 'No description'}</p>
        <p class="muted-p">Owner: <b>${esc(d.project.owner_name)}</b> &middot; Created ${fmt(d.project.created_at)} &middot; ${d.task_done}/${d.task_total} tasks done</p>
        <div class="panel-head"><h4 style="margin:12px 0 8px">Team Members (${d.members.length})</h4><button class="btn btn-light btn-sm" id="addMember">+ Add member</button></div>
        <div class="chips">${d.members.map((m) => `<span class="pill user chip-x" title="${esc(m.email)}">${esc(m.name)}${m.role === 'owner' ? ' (Owner)' : `<button class="chip-rm" data-rm="${esc(m.id)}" data-name="${esc(m.name)}" aria-label="Remove ${esc(m.name)}" type="button">&times;</button>`}</span>`).join('')}</div>
      </div>`;
    $('#delProject').onclick = async () => {
      if (!(await confirmBox(`Delete project "${d.project.name}" and all its tasks? This cannot be undone.`, { title: 'Delete project', okText: 'Delete' }))) return;
      try { await api('/admin/projects/' + pid, 'DELETE'); location.href = '/admin/projects'; } catch (e) { toast(e.message, true); }
    };
    $('#editProject').onclick = () => editProject(d);
    $('#addMember').onclick = addMember;
    $$('[data-rm]').forEach((b) => (b.onclick = async () => {
      if (!(await confirmBox(`Remove ${b.dataset.name} from this project? Their tasks become unassigned.`, { title: 'Remove member', okText: 'Remove' }))) return;
      try { await api(`/admin/projects/${pid}/members/${b.dataset.rm}`, 'DELETE'); toast('Member removed'); load(); } catch (e) { toast(e.message, true); }
    }));
  }

  function editProject(d) {
    let color = d.project.color;
    openModal(`<h3>Edit project</h3><form id="eForm">
      <label>Name</label><input name="name" required maxlength="80" value="${esc(d.project.name)}" />
      <label>Description</label><textarea name="description" maxlength="2000">${esc(d.project.description)}</textarea>
      <label>Owner</label><select name="owner_id">${d.members.map((m) => `<option value="${esc(m.id)}" ${m.role === 'owner' ? 'selected' : ''}>${esc(m.name)} (${esc(m.email)})</option>`).join('')}</select>
      <label>Theme color</label><div class="swatches">${COLORS.map((c) => `<button type="button" class="swatch ${c === color ? 'selected' : ''}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
      <div class="error" id="eErr" role="alert"></div>
      <div class="modal-actions"><button class="btn btn-light" type="button" id="eNo">Cancel</button><button class="btn" type="submit">Save changes</button></div></form>`);
    $('#eNo').onclick = closeModal;
    $$('.swatch').forEach((b) => (b.onclick = () => { color = b.dataset.c; $$('.swatch').forEach((x) => x.classList.toggle('selected', x === b)); }));
    $('#eForm').onsubmit = (e) => { e.preventDefault(); withBusy(e.target.querySelector('button[type=submit]'), async () => {
      const f = Object.fromEntries(new FormData(e.target)); f.color = color;
      try { await api('/admin/projects/' + pid, 'PATCH', f); closeModal(); toast('Project updated'); shellDone = false; load(); }
      catch (err) { $('#eErr').textContent = err.message; }
    }); };
  }

  function addMember() {
    openModal(`<h3>Add member</h3><form id="mForm"><label>User email</label><input name="email" type="email" required placeholder="user@example.com" />
      <div class="error" id="mErr" role="alert"></div>
      <div class="modal-actions"><button class="btn btn-light" type="button" id="mNo">Cancel</button><button class="btn" type="submit">Add</button></div></form>`);
    $('#mNo').onclick = closeModal;
    $('#mForm').onsubmit = (e) => { e.preventDefault(); withBusy(e.target.querySelector('button[type=submit]'), async () => {
      try { await api(`/admin/projects/${pid}/members`, 'POST', { email: e.target.email.value }); closeModal(); toast('Member added'); load(); }
      catch (err) { $('#mErr').textContent = err.message; }
    }); };
  }

  async function taskModal(id) {
    try {
      const { task, comments } = await api('/admin/tasks/' + id);
      const opt = (arr, v) => arr.map((x) => `<option value="${x}" ${x === v ? 'selected' : ''}>${esc(names[x] || x[0].toUpperCase() + x.slice(1))}</option>`).join('');
      openModal(`<h3>${esc(task.title)}</h3>
        <p class="muted-p">${esc(task.description) || 'No description'}</p>
        <p class="muted-p">Assignee: <b>${esc(task.assignee_name || 'Unassigned')}</b> &middot; Due: ${esc(task.due_date || 'none')} &middot; Created by ${esc(task.creator_name)}</p>
        <div class="two" style="gap:12px">
          <div><label>Status</label><select id="tStatus">${opt(['todo', 'inprogress', 'review', 'done'], task.status)}</select></div>
          <div><label>Priority</label><select id="tPrio">${opt(['low', 'medium', 'high'], task.priority)}</select></div>
        </div>
        <h4>Comments (${comments.length})</h4>
        <div id="cList">${comments.length ? comments.map((c) => `<div class="list-row"><span class="cell-text"><b>${esc(c.user_name)}</b> <small>${fmt(c.created_at)}</small><br>${esc(c.body)}</span><button class="btn btn-danger btn-sm" data-dc="${esc(c.id)}" type="button">Delete</button></div>`).join('') : '<div class="empty">No comments</div>'}</div>
        <div class="modal-actions"><button class="btn btn-danger" id="tDel" type="button">Delete task</button><button class="btn btn-light" id="tClose" type="button">Close</button></div>`);
      $('#tClose').onclick = closeModal;
      const upd = async (patch) => { try { await api('/admin/tasks/' + id, 'PATCH', patch); toast('Task updated'); load(); } catch (e) { toast(e.message, true); } };
      $('#tStatus').onchange = (e) => upd({ status: e.target.value });
      $('#tPrio').onchange = (e) => upd({ priority: e.target.value });
      $('#tDel').onclick = async () => {
        if (!(await confirmBox('Delete this task and its comments?', { title: 'Delete task', okText: 'Delete' }))) return;
        try { await api('/admin/tasks/' + id, 'DELETE'); toast('Task deleted'); load(); } catch (e) { toast(e.message, true); }
      };
      $$('[data-dc]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox('Delete this comment?', { title: 'Delete comment', okText: 'Delete' }))) return;
        try { await api('/admin/comments/' + b.dataset.dc, 'DELETE'); toast('Comment deleted'); taskModal(id); } catch (e) { toast(e.message, true); }
      }));
    } catch (e) { toast(e.message, true); }
  }

  async function load() {
    const my = ++seq;
    try {
      const d = await api(`/admin/projects/${pid}` + qs({ page: q.page, limit: q.limit }));
      if (my !== seq) return;
      cur = d;
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      if (!shellDone) {
        shellDone = true;
        if (!$('#head')) $('#content').innerHTML = `<a href="/admin/projects" class="back-link">&larr; All projects</a><div id="head"></div>
          <h3 class="sec-title">Tasks <span class="count-chip" id="taskTotal"></span></h3><div id="list"></div><div id="pager"></div>`;
        header(d);
      } else if (d.members) header(d);
      $('#taskTotal').textContent = d.task_total;
      $('#list').innerHTML = d.tasks.length ? `<div class="table-wrap"><table class="responsive-table">
        <thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th><th>Comments</th><th>Actions</th></tr></thead>
        <tbody>${d.tasks.map((t) => `<tr>
          <td data-label="Task"><b>${esc(t.title)}</b></td>
          <td data-label="Status">${esc(names[t.status] || t.status)}</td>
          <td data-label="Priority"><span class="pill prio-${esc(t.priority)}">${esc(t.priority)}</span></td>
          <td data-label="Assignee">${esc(t.assignee_name || '—')}</td>
          <td data-label="Due">${esc(t.due_date || '—')}</td>
          <td data-label="Comments">${t.comment_count}</td>
          <td data-label="Actions"><div class="actions"><button class="btn btn-light btn-sm" data-t="${esc(t.id)}">Manage</button></div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No tasks in this project</div>';
      $$('[data-t]').forEach((b) => (b.onclick = () => taskModal(b.dataset.t)));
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
