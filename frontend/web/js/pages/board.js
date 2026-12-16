// ---------- Kanban Board ----------
async function renderProject(id) {
  app.innerHTML = '<div class="container"><div class="empty">Loading project board...</div></div>';
  let data;
  try {
    data = await api('/projects/' + id);
  } catch (e) {
    toast(e.message, true);
    app.innerHTML = `<div class="container"><div class="empty">${esc(e.message)}<br><br><a class="btn btn-light btn-sm" href="/projects">&larr; Back to Projects</a></div></div>`;
    return;
  }
  state.project = data;
  state.filters = { search: '', priority: '', assignee: '' };
  state.colLimit = {};
  document.title = data.project.name + ' — TaskFlow';
  const { project } = state.project;
  const isOwner = String(project.owner_id) === String(state.user.id);

  app.innerHTML = `
    <div class="container">
      <div class="board-head">
        <div>
          <a href="/projects" class="back-link">&larr; Back to Projects</a>
          <div class="board-title-row">
            <span class="board-dot" id="pDot" style="background:${esc(project.color || '#6366f1')}"></span>
            <h2 id="pTitle"></h2>
            <span class="live-label"><span id="liveDot" class="live-dot"></span><span id="liveLabel">Connecting...</span></span>
          </div>
          <p id="pDesc"></p>
        </div>
        <div class="board-right">
          <div class="members" id="memberBar"></div>
          <div class="board-actions">
            <button class="btn btn-light btn-sm" id="toggleActivity">${state.showActivity ? 'Hide Activity' : 'Show Activity'}</button>
            <button class="btn btn-light btn-sm" id="manageMembers">Team (${data.members.length})</button>
            ${isOwner
              ? '<button class="btn btn-light btn-sm" id="editProject">Settings</button><button class="btn btn-danger btn-sm" id="delProject">Delete</button>'
              : '<button class="btn btn-light btn-sm" id="leaveProject">Leave Project</button>'}
          </div>
        </div>
      </div>

      <div class="filter-bar">
        <input id="fSearch" placeholder="Search tasks or #tags..." />
        <select id="fPriority">
          <option value="">All Priorities</option>
          <option value="high">High Priority</option>
          <option value="medium">Medium Priority</option>
          <option value="low">Low Priority</option>
        </select>
        <select id="fAssignee">
          <option value="">All Assignees</option>
          <option value="unassigned">Unassigned</option>
          ${data.members.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}
        </select>
        <button class="btn btn-light btn-sm" id="fReset">Reset</button>
        <div class="filter-spacer"></div>
        <button class="btn btn-sm" id="quickAddTask">+ New Task</button>
      </div>

      <div class="board-shell ${state.showActivity ? 'with-activity' : ''}" id="boardShell">
        <div class="board" id="board"></div>
        <aside class="activity-panel ${state.showActivity ? '' : 'hidden'}" id="activityPanel">
          <h4>Recent Activity</h4>
          <div id="activityList"></div>
        </aside>
      </div>
    </div>`;

  renderHead();
  renderBoard();
  renderActivity();

  $('#fSearch').oninput = (e) => { state.filters.search = e.target.value.toLowerCase(); renderBoard(); };
  $('#fPriority').onchange = (e) => { state.filters.priority = e.target.value; renderBoard(); };
  $('#fAssignee').onchange = (e) => { state.filters.assignee = e.target.value; renderBoard(); };
  $('#fReset').onclick = () => {
    state.filters = { search: '', priority: '', assignee: '' };
    $('#fSearch').value = ''; $('#fPriority').value = ''; $('#fAssignee').value = '';
    renderBoard();
  };
  $('#quickAddTask').onclick = () => taskModal(null, 'todo');

  $('#toggleActivity').onclick = () => {
    state.showActivity = !state.showActivity;
    $('#activityPanel').classList.toggle('hidden', !state.showActivity);
    $('#boardShell').classList.toggle('with-activity', state.showActivity);
    $('#toggleActivity').textContent = state.showActivity ? 'Hide Activity' : 'Show Activity';
  };

  $('#manageMembers').onclick = membersModal;
  if (isOwner) {
    $('#editProject').onclick = () => projectModal(state.project.project);
    $('#delProject').onclick = async () => {
      if (!(await confirmBox('This project, all its tasks and comments will be deleted permanently for every member.', { title: 'Delete project', okText: 'Delete' }))) return;
      try { await api('/projects/' + project.id, 'DELETE'); location.href = '/projects'; } catch (e) { toast(e.message, true); }
    };
  } else {
    $('#leaveProject').onclick = async () => {
      if (!(await confirmBox('You will lose access to this board.', { title: 'Leave project', okText: 'Leave' }))) return;
      try { await api(`/projects/${project.id}/leave`, 'POST'); toast('You left the project'); location.href = '/projects'; } catch (e) { toast(e.message, true); }
    };
  }

  const s = connectSocket();
  if (s) bindBoardSocket(s);
  const tid = getParams().get('task');
  if (tid) openTask(tid);
}

function renderHead() {
  if (!state.project) return;
  const { project, members } = state.project;
  $('#pTitle').textContent = project.name;
  $('#pDesc').textContent = project.description || '';
  if ($('#pDot')) $('#pDot').style.background = project.color || '#6366f1';
  if ($('#manageMembers')) $('#manageMembers').textContent = `Team (${members.length})`;
  $('#memberBar').innerHTML = members.map((m) => {
    const online = state.onlineUserIds.includes(String(m.id)) || String(m.id) === String(state.user.id);
    return `<span class="avatar-wrap" title="${esc(m.name)} (${esc(m.email)})${online ? ' - Online' : ''}">
      <span class="avatar">${esc(initials(m.name))}</span>
      ${online ? '<span class="online-dot"></span>' : ''}
    </span>`;
  }).join('');
}

function renderActivity() {
  const box = $('#activityList');
  if (!box || !state.project) return;
  const items = state.project.activity || [];
  if (!items.length) {
    box.innerHTML = '<div style="color:var(--muted);font-size:13px">No activity recorded yet.</div>';
    return;
  }
  box.innerHTML = items.map((a) => `
    <div class="act-item">
      <b>${esc(a.user_name || 'System')}</b> ${esc(a.action)}
      <small>${esc(fmtDate(a.created_at))}</small>
    </div>`).join('');
}

function renderAssigneeFilter() {
  const sel = $('#fAssignee');
  if (!sel || !state.project) return;
  const prev = state.filters.assignee;
  sel.innerHTML = `<option value="">All Assignees</option><option value="unassigned">Unassigned</option>` +
    state.project.members.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : '';
  state.filters.assignee = sel.value;
}

async function refreshProject(quiet) {
  if (!state.project) return;
  try {
    const d = await api('/projects/' + state.project.project.id);
    state.project = d;
    renderHead(); renderAssigneeFilter(); renderBoard(); renderActivity();
  } catch (e) { if (!quiet) toast(e.message, true); }
}

function taskCard(t) {
  const today = todayStr();
  const overdue = t.due_date && t.due_date < today && t.status !== 'done';
  const tags = (t.tags || '').split(',').map((s) => s.trim()).filter(Boolean);
  const hasChecklist = t.subtask_total > 0;
  const allChecked = hasChecklist && t.subtask_done === t.subtask_total;

  return `<div class="task-card p-${t.priority}" draggable="true" data-id="${esc(t.id)}">
    <div class="task-tags">
      <span class="prio-badge ${t.priority}">${esc(t.priority)}</span>
      ${tags.map((tag) => `<span class="tag-chip">#${esc(tag)}</span>`).join('')}
    </div>
    <div class="title">${esc(t.title)}</div>
    <div class="foot">
      <span class="foot-meta">
        ${t.due_date ? `<span class="due ${overdue ? 'overdue' : ''}">&#128197; ${esc(t.due_date)}</span>` : ''}
        ${hasChecklist ? `<span class="subtask-pill ${allChecked ? 'done' : ''}">&#9745; ${t.subtask_done}/${t.subtask_total}</span>` : ''}
        ${t.comment_count ? `<span>&#128172; ${t.comment_count}</span>` : ''}
      </span>
      ${t.assignee_name ? `<span class="avatar sm" title="${esc(t.assignee_name)}">${esc(initials(t.assignee_name))}</span>` : '<span></span>'}
    </div>
  </div>`;
}

function matchesFilter(t) {
  const { search, priority, assignee } = state.filters;
  if (priority && t.priority !== priority) return false;
  if (assignee === 'unassigned' && t.assignee_id !== null) return false;
  if (assignee && assignee !== 'unassigned' && String(t.assignee_id) !== String(assignee)) return false;
  if (search) {
    const hay = `${t.title} ${t.description || ''} ${t.tags || ''}`.toLowerCase();
    if (!hay.includes(search)) return false;
  }
  return true;
}

function renderBoard() {
  const board = $('#board');
  if (!board || !state.project) return;
  const tasks = state.project.tasks.filter(matchesFilter);
  board.innerHTML = COLUMNS.map((c) => {
    const list = tasks.filter((t) => t.status === c.key).sort((a, b) => a.position - b.position);
    const limit = state.colLimit[c.key] || COLUMN_PAGE;
    const shown = list.slice(0, limit);
    const left = list.length - shown.length;
    return `<div class="column" data-status="${c.key}">
      <div class="col-head">
        <span class="col-title"><span class="col-dot" style="background:${c.color}"></span>${c.label}</span>
        <span class="count">${list.length}</span>
      </div>
      <div class="cards">${shown.map(taskCard).join('')}</div>
      ${left > 0 ? `<button class="show-more" data-status="${c.key}">Show ${Math.min(COLUMN_PAGE, left)} more (${left} left)</button>` : ''}
      <button class="add-task" data-status="${c.key}">+ Add task</button>
    </div>`;
  }).join('');

  board.querySelectorAll('.show-more').forEach((b) => (b.onclick = () => {
    state.colLimit[b.dataset.status] = (state.colLimit[b.dataset.status] || COLUMN_PAGE) + COLUMN_PAGE;
    renderBoard();
  }));

  board.querySelectorAll('.add-task').forEach((b) => (b.onclick = () => taskModal(null, b.dataset.status)));
  board.querySelectorAll('.task-card').forEach((c) => {
    c.onclick = () => openTask(c.dataset.id);
    c.ondragstart = (e) => { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); };
    c.ondragend = () => c.classList.remove('dragging');
  });
  board.querySelectorAll('.column').forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('drag-over'); };
    col.ondragleave = (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over'); };
    col.ondrop = async (e) => {
      e.preventDefault(); col.classList.remove('drag-over');
      const id = e.dataTransfer.getData('text/plain');
      const task = state.project.tasks.find((t) => String(t.id) === String(id));
      if (!task) return;
      const status = col.dataset.status;
      const cards = [...col.querySelectorAll('.task-card')].filter((c) => String(c.dataset.id) !== String(id));
      let pos = cards.length;
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { pos = i; break; }
      }
      try {
        await api('/tasks/' + id, 'PUT', { status, position: pos });
        await refreshProject(true);
        updateMyTasksCount();
      } catch (err) { toast(err.message, true); }
    };
  });
}


// ---------- boot ----------
if (requireLogin()) {
  initLayout('projects');
  const pid = getParams().get('id');
  if (!pid) location.replace('/projects');
  else renderProject(pid);
}
