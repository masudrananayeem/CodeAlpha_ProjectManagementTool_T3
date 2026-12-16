// ---------- Projects ----------
async function projects() {
  try {
    const d = await api(`/admin/projects?q=${encodeURIComponent(state.q.projects)}&page=${state.page.projects}`);
    $('#content').innerHTML = `<div class="main-head"><h2>Project Oversight</h2></div>${toolbar('projects', 'Search by project name...')}
      <div class="table-wrap"><table>
        <tr><th>Project Name</th><th>Owner</th><th>Members</th><th>Progress</th><th>Created</th><th>Actions</th></tr>
        ${d.projects.length ? d.projects.map((p) => {
          const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
          return `<tr>
            <td><div class="user-cell"><span class="avatar-sm" style="background:${esc(p.color || '#6366f1')}">${esc(initials(p.name))}</span><b>${esc(p.name)}</b></div></td>
            <td>${esc(p.owner_name)}</td><td>${p.member_count}</td>
            <td><span class="progress"><div style="width:${pct}%"></div></span>${p.done_count}/${p.task_count} (${pct}%)</td><td>${fmt(p.created_at)}</td>
            <td><div class="actions"><button class="btn btn-light btn-sm" data-view-p="${esc(p.id)}">Inspect</button>
            <button class="btn btn-danger btn-sm" data-del-p="${esc(p.id)}" data-name="${esc(p.name)}">Delete</button></div></td></tr>`;
        }).join('') : '<tr><td colspan="6" class="empty">No matching projects found</td></tr>'}
      </table></div>${pager('projects', d)}`;
    bindSearch('projects'); bindPager('projects', d);
    root.querySelectorAll('[data-view-p]').forEach((b) => (b.onclick = () => projectModal(b.dataset.viewP)));
    root.querySelectorAll('[data-del-p]').forEach((b) => (b.onclick = async () => {
      if (!confirm(`Delete project "${b.dataset.name}" and all its tasks?`)) return;
      try { await api('/admin/projects/' + b.dataset.delP, 'DELETE'); toast('Project deleted'); projects(); } catch (e) { toast(e.message, true); }
    }));
  } catch (e) { toast(e.message, true); }
}

async function projectModal(id) {
  try {
    const d = await api('/admin/projects/' + id);
    const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    $('#modalRoot').innerHTML = `<div class="overlay" id="ov"><div class="modal">
      <h3>${esc(d.project.name)}</h3>
      <p style="color:var(--muted)">${esc(d.project.description) || 'No description'}<br>Owner: <b>${esc(d.project.owner_name)}</b></p>
      <h4>Team Members (${d.members.length})</h4>
      <div>${d.members.map((m) => `<span class="pill user" style="margin:0 6px 6px 0">${esc(m.name)}${m.role === 'owner' ? ' (Owner)' : ''}</span>`).join('')}</div>
      <h4>Tasks (${d.tasks.length})</h4>
      ${d.tasks.length ? d.tasks.map((t) => `<div class="list-row"><span><b>${esc(t.title)}</b><br><small>${esc(names[t.status])} &middot; ${esc(t.priority)}${t.assignee_name ? ' &middot; ' + esc(t.assignee_name) : ''}</small></span><small>${t.comment_count} comments</small></div>`).join('') : '<div class="empty">No tasks in this project</div>'}
      <div class="modal-actions"><button class="btn btn-light" id="closeM">Close</button></div></div></div>`;
    const close = () => ($('#modalRoot').innerHTML = '');
    $('#closeM').onclick = close;
    $('#ov').onmousedown = (e) => { if (e.target.id === 'ov') close(); };
  } catch (e) { toast(e.message, true); }
}
