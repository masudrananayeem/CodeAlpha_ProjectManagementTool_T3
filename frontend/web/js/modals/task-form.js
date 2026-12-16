// ---------- Task Create / Edit Modal ----------
function memberOptions(selected) {
  return '<option value="">Unassigned</option>' + state.project.members.map((m) => `<option value="${esc(m.id)}" ${String(m.id) === String(selected) ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
}

function taskModal(task, status) {
  openModal(`
    <h3>${task ? 'Edit Task' : 'Create New Task'}</h3>
    <form id="tForm">
      <label>Title</label>
      <input name="title" required maxlength="150" placeholder="e.g. Design landing page hero" value="${esc(task ? task.title : '')}" />
      <label>Description</label>
      <textarea name="description" placeholder="Add acceptance criteria, links, or notes...">${esc(task ? task.description : '')}</textarea>
      <div class="row2">
        <div><label>Column / Status</label><select name="status">${COLUMNS.map((c) => `<option value="${c.key}" ${(task ? task.status : status) === c.key ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
        <div><label>Priority</label><select name="priority">${['low', 'medium', 'high'].map((p) => `<option value="${p}" ${(task ? task.priority : 'medium') === p ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}</select></div>
      </div>
      <div class="row2">
        <div><label>Assignee</label><select name="assignee_id">${memberOptions(task ? task.assignee_id : null)}</select></div>
        <div><label>Due Date</label><input type="date" name="due_date" value="${esc(task && task.due_date ? task.due_date : '')}" /></div>
      </div>
      <label>Labels / Tags (comma-separated)</label>
      <input name="tags" placeholder="e.g. frontend, bug, v2" value="${esc(task && task.tags ? task.tags : '')}" />
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="cancelT">Cancel</button>
        <button class="btn" type="submit">${task ? 'Save Changes' : 'Create Task'}</button>
      </div>
    </form>`);
  $('#cancelT').onclick = () => (task ? openTask(task.id) : closeModal());
  $('#tForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.assignee_id = f.assignee_id || null;
    f.due_date = f.due_date || null;
    try {
      if (task) {
        await api('/tasks/' + task.id, 'PUT', f);
        await refreshProject(true);
        updateMyTasksCount();
        openTask(task.id);
      } else {
        await api('/projects/' + state.project.project.id + '/tasks', 'POST', f);
        closeModal();
        await refreshProject(true);
        updateMyTasksCount();
      }
    } catch (err) { toast(err.message, true); }
  };
}
