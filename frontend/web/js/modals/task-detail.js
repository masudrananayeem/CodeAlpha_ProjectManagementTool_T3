// ---------- Task Detail Modal (Subtasks + Comments) ----------
function commentHTML(c) {
  const canDelete = String(c.user_id) === String(state.user.id) || String(state.project.project.owner_id) === String(state.user.id);
  return `<div class="comment" data-comment="${esc(c.id)}">
    <div class="who"><span>${esc(c.user_name)} <span class="when">${esc(fmtDate(c.created_at))}</span></span>
    ${canDelete ? `<button class="link-btn danger-link" data-del="${esc(c.id)}">Delete</button>` : ''}</div>
    <div class="body">${esc(c.body)}</div></div>`;
}
function bindCommentDelete(root) {
  root.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      try { await api('/comments/' + b.dataset.del, 'DELETE'); const el = b.closest('.comment'); if (el) el.remove(); syncCommentCount(); await refreshProject(true); }
      catch (e) { toast(e.message, true); }
    };
  });
}
function syncCommentCount() {
  const el = $('#commentCount');
  const box = $('#commentList');
  if (el && box) el.textContent = box.querySelectorAll('.comment').length;
}
function appendComment(c) {
  const box = $('#commentList');
  if (!box || box.querySelector(`[data-comment="${c.id}"]`)) return;
  const empty = $('#noComments'); if (empty) empty.remove();
  box.insertAdjacentHTML('beforeend', commentHTML(c));
  bindCommentDelete(box);
  syncCommentCount();
  box.scrollTop = box.scrollHeight;
}

async function openTask(id, silent) {
  const prevCommentDraft = silent && $('#cForm textarea') ? $('#cForm textarea').value : '';
  const prevSubDraft = silent && $('#subForm input') ? $('#subForm input').value : '';
  let data;
  try { data = await api('/tasks/' + id); } catch (e) { if (!silent) toast(e.message, true); return; }
  const { task, comments, subtasks = [] } = data;
  state.openTaskId = id;
  if (!silent && getParams().get('task') !== String(id)) setParams({ task: id }, false);
  const col = COLUMNS.find((c) => c.key === task.status);
  const tags = (task.tags || '').split(',').map((s) => s.trim()).filter(Boolean);
  const doneSubs = subtasks.filter((s) => s.is_done).length;

  openModal(`
    <div class="task-layout">
      <div>
        <div class="task-tags" style="margin-bottom:8px">
          <span class="prio-badge ${task.priority}">${esc(task.priority)}</span>
          ${tags.map((tag) => `<span class="tag-chip">#${esc(tag)}</span>`).join('')}
        </div>
        <h3>${esc(task.title)}</h3>
        <p style="white-space:pre-wrap;color:var(--text-secondary);font-size:14px;line-height:1.5">${esc(task.description) || '<span style="color:var(--muted)">No description added.</span>'}</p>
        <div class="row2" style="font-size:13.5px;margin-top:14px;background:var(--bg-subtle);padding:12px;border-radius:10px">
          <div><b>Status:</b> ${esc(col ? col.label : task.status)}</div>
          <div><b>Assignee:</b> ${esc(task.assignee_name || 'Unassigned')}</div>
          <div><b>Due Date:</b> ${esc(task.due_date || 'None')}</div>
          <div><b>Created by:</b> ${esc(task.creator_name)}</div>
        </div>
        <label class="move-row">Move to
          <select id="moveStatus">${COLUMNS.map((c) => `<option value="${c.key}" ${c.key === task.status ? 'selected' : ''}>${c.label}</option>`).join('')}</select>
        </label>

        <div class="checklist-box">
          <div class="checklist-head">
            <span>Checklist (${doneSubs}/${subtasks.length})</span>
          </div>
          <div id="subtaskList">
            ${subtasks.map((s) => `
              <div class="subtask-row ${s.is_done ? 'checked' : ''}" data-sub="${esc(s.id)}">
                <label class="subtask-left" style="margin:0;font-weight:500">
                  <input type="checkbox" ${s.is_done ? 'checked' : ''} data-toggle-sub="${esc(s.id)}" />
                  <span>${esc(s.title)}</span>
                </label>
                <button type="button" class="link-btn danger-link" data-del-sub="${esc(s.id)}">&times;</button>
              </div>`).join('')}
          </div>
          <form class="subtask-form" id="subForm">
            <input name="title" placeholder="Add a checklist item..." required maxlength="200" />
            <button class="btn btn-light btn-sm" type="submit">Add</button>
          </form>
        </div>

        <div class="modal-actions" style="justify-content:flex-start">
          <button class="btn btn-light btn-sm" id="editTask">Edit Task</button>
          <button class="btn btn-danger btn-sm" id="delTask">Delete</button>
          <button class="btn btn-light btn-sm" id="closeTask">Close</button>
        </div>
      </div>

      <div>
        <h3>Comments (<span id="commentCount">${comments.length}</span>)</h3>
        <div class="comments" id="commentList">${comments.length ? comments.map(commentHTML).join('') : '<div id="noComments" class="empty" style="padding:18px 0">No comments yet. Start the discussion!</div>'}</div>
        <form class="comment-form" id="cForm">
          <textarea name="body" placeholder="Write a comment..." required></textarea>
          <button class="btn btn-sm" type="submit">Send</button>
        </form>
      </div>
    </div>`, true);

  const list = $('#commentList');
  list.scrollTop = list.scrollHeight;
  if (prevCommentDraft && $('#cForm textarea')) $('#cForm textarea').value = prevCommentDraft;
  if (prevSubDraft && $('#subForm input')) $('#subForm input').value = prevSubDraft;
  bindCommentDelete(list);

  document.querySelectorAll('[data-toggle-sub]').forEach((cb) => {
    cb.onchange = async () => {
      try {
        await api(`/tasks/${id}/subtasks/${cb.dataset.toggleSub}`, 'PATCH', { is_done: cb.checked });
        await refreshProject(true);
        openTask(id, true);
      } catch (e) { toast(e.message, true); }
    };
  });
  document.querySelectorAll('[data-del-sub]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/tasks/${id}/subtasks/${btn.dataset.delSub}`, 'DELETE');
        await refreshProject(true);
        openTask(id, true);
      } catch (e) { toast(e.message, true); }
    };
  });
  $('#subForm').onsubmit = async (e) => {
    e.preventDefault();
    const inp = e.target.title;
    try {
      await api(`/tasks/${id}/subtasks`, 'POST', { title: inp.value });
      inp.value = '';
      await refreshProject(true);
      openTask(id, true);
    } catch (e) { toast(e.message, true); }
  };

  $('#moveStatus').onchange = async (e) => {
    try {
      await api('/tasks/' + id, 'PUT', { status: e.target.value });
      await refreshProject(true);
      updateMyTasksCount();
      openTask(id, true);
      toast('Task moved');
    } catch (err) { toast(err.message, true); }
  };
  $('#closeTask').onclick = closeModal;
  $('#editTask').onclick = () => taskModal(task);
  $('#delTask').onclick = async () => {
    if (!(await confirmBox('This task and its comments will be deleted permanently.', { title: 'Delete task', okText: 'Delete' }))) return;
    try { await api('/tasks/' + id, 'DELETE'); closeModal(); await refreshProject(true); updateMyTasksCount(); } catch (e) { toast(e.message, true); }
  };
  $('#cForm').onsubmit = async (e) => {
    e.preventDefault();
    const ta = e.target.body;
    try {
      const d = await api('/tasks/' + id + '/comments', 'POST', { body: ta.value });
      ta.value = '';
      appendComment(d.comment);
      const t = state.project.tasks.find((x) => String(x.id) === String(id)); if (t) t.comment_count = (t.comment_count || 0) + 1;
      renderBoard();
    } catch (err) { toast(err.message, true); }
  };
}
