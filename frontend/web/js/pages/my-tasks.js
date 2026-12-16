// ---------- My Tasks Across All Projects ----------
async function renderMyTasks() {
  app.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h2>My Assigned Tasks</h2>
          <p class="page-sub">All tasks assigned to you across every workspace project.</p>
        </div>
      </div>
      <div id="myTasksBody"><div class="empty">Loading your tasks...</div></div>
    </div>`;
  const seq = state.seq;
  try {
    const { tasks } = await api('/tasks/mine/list');
    if (seq !== state.seq) return;
    const body = $('#myTasksBody');
    if (!tasks.length) {
      body.innerHTML = '<div class="empty">You have no assigned tasks right now.</div>';
      return;
    }
    const statusMap = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    body.innerHTML = `<div class="task-table-wrap"><table class="task-table">
      <thead><tr><th>Task</th><th>Project</th><th>Status</th><th>Priority</th><th>Checklist</th><th>Due Date</th></tr></thead>
      <tbody>
        ${tasks.map((t) => {
          const overdue = t.due_date && t.due_date < today && t.status !== 'done';
          return `<tr style="cursor:pointer" data-pid="${esc(t.project_id)}" data-tid="${esc(t.id)}">
            <td><b>${esc(t.title)}</b></td>
            <td><span class="proj-pill"><span class="board-dot" style="background:${esc(t.project_color || '#6366f1')}"></span>${esc(t.project_name)}</span></td>
            <td>${esc(statusMap[t.status] || t.status)}</td>
            <td><span class="prio-badge ${t.priority}">${esc(t.priority)}</span></td>
            <td>${t.subtask_total ? `${t.subtask_done}/${t.subtask_total}` : '-'}</td>
            <td style="${overdue ? 'color:var(--danger);font-weight:700' : ''}">${esc(t.due_date || '-')}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table></div>`;
    body.querySelectorAll('tr[data-tid]').forEach((tr) => {
      tr.onclick = () => {
        state.pendingTask = tr.dataset.tid;
        location.hash = '#/project/' + tr.dataset.pid;
      };
    });
  } catch (e) { toast(e.message, true); }
}


function projectModal(existing) {
  let selectedColor = (existing && existing.color) || PROJECT_COLORS[0];
  openModal(`
    <h3>${existing ? 'Project Settings' : 'Create New Project'}</h3>
    <form id="pForm">
      <label>Project Name</label>
      <input name="name" required maxlength="80" placeholder="e.g. Website Launch Q4" value="${esc(existing ? existing.name : '')}" />
      <label>Description</label>
      <textarea name="description" placeholder="What is this project about?">${esc(existing ? existing.description : '')}</textarea>
      <label>Theme Color</label>
      <div class="swatches" id="colorSwatches">
        ${PROJECT_COLORS.map((c) => `<button type="button" class="swatch ${c === selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="cancelP">Cancel</button>
        <button class="btn" type="submit">${existing ? 'Save Changes' : 'Create Project'}</button>
      </div>
    </form>`);
  $('#cancelP').onclick = closeModal;
  document.querySelectorAll('#colorSwatches .swatch').forEach((btn) => {
    btn.onclick = () => {
      selectedColor = btn.dataset.color;
      document.querySelectorAll('#colorSwatches .swatch').forEach((s) => s.classList.remove('selected'));
      btn.classList.add('selected');
    };
  });
  $('#pForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.color = selectedColor;
    try {
      if (existing) { await api('/projects/' + existing.id, 'PUT', f); closeModal(); refreshProject(); }
      else { const d = await api('/projects', 'POST', f); closeModal(); location.hash = '#/project/' + d.project.id; }
    } catch (err) { toast(err.message, true); }
  };
}
