// ---------- Projects Dashboard ----------
function renderProjectCards() {
  const g = $('#projGrid');
  if (!g) return;
  const { search, role } = state.projectFilter;
  const list = state.projectsCache.filter((p) => {
    const isOwn = String(p.owner_id) === String(state.user.id);
    if (role === 'owned' && !isOwn) return false;
    if (role === 'shared' && isOwn) return false;
    if (search && !`${p.name} ${p.description || ''}`.toLowerCase().includes(search)) return false;
    return true;
  });
  if (!list.length) {
    g.innerHTML = `<div class="empty" style="grid-column:1/-1">${state.projectsCache.length ? 'No projects match your filter.' : 'No projects yet. Click <b>+ New Project</b> to create your first board.'}</div>`;
    return;
  }
  g.innerHTML = list.map((p) => {
    const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
    const isOwn = String(p.owner_id) === String(state.user.id);
    const col = p.color || '#6366f1';
    return `<div class="project-card" style="--proj-color:${esc(col)}" data-id="${esc(p.id)}">
      <div>
        <div class="project-card-top">
          <div class="project-title-wrap">
            <span class="project-badge-icon" style="background:${esc(col)}">${esc(initials(p.name))}</span>
            <h3>${esc(p.name)}</h3>
          </div>
          <span class="role-tag ${isOwn ? 'owner' : ''}">${isOwn ? 'Owner' : 'Member'}</span>
        </div>
        <p>${esc(p.description || 'No description provided.')}</p>
      </div>
      <div>
        <div class="progress"><div style="width:${pct}%"></div></div>
        <div class="meta"><span>${p.done_count}/${p.task_count} tasks (${pct}%)</span><span>${p.member_count} member${p.member_count > 1 ? 's' : ''}</span></div>
      </div>
    </div>`;
  }).join('');
  g.querySelectorAll('.project-card').forEach((c) => (c.onclick = () => (location.hash = '#/project/' + c.dataset.id)));
}

async function renderProjects() {
  state.projectFilter = { search: '', role: 'all' };
  const firstName = (state.user.name || 'there').split(' ')[0];
  app.innerHTML = `
    <div class="container">
      <div class="hero-banner">
        <div>
          <h2>Welcome back, ${esc(firstName)}</h2>
          <p>Organize team boards, track milestones, and ship faster in real time.</p>
        </div>
        <button class="btn" id="newProject">+ New Project</button>
      </div>
      <div id="kpiStrip" class="kpi-grid"></div>
      <div class="proj-toolbar">
        <input id="projSearch" placeholder="Search projects..." />
        <div class="proj-tabs" id="projTabs">
          <button class="proj-tab active" data-role="all">All</button>
          <button class="proj-tab" data-role="owned">Owned by me</button>
          <button class="proj-tab" data-role="shared">Shared with me</button>
        </div>
      </div>
      <div id="projGrid" class="grid"><div class="empty" style="grid-column:1/-1">Loading projects...</div></div>
    </div>`;
  $('#newProject').onclick = () => projectModal();
  $('#projSearch').oninput = (e) => { state.projectFilter.search = e.target.value.toLowerCase(); renderProjectCards(); };
  $('#projTabs').querySelectorAll('.proj-tab').forEach((btn) => {
    btn.onclick = () => {
      state.projectFilter.role = btn.dataset.role;
      $('#projTabs').querySelectorAll('.proj-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderProjectCards();
    };
  });

  const seq = state.seq;
  try {
    const [{ projects }, { tasks: myTasks }] = await Promise.all([api('/projects'), api('/tasks/mine/list')]);
    if (seq !== state.seq || !$('#projGrid')) return;
    state.projectsCache = projects;

    const totalTasks = projects.reduce((acc, p) => acc + p.task_count, 0);
    const doneTasks = projects.reduce((acc, p) => acc + p.done_count, 0);
    const myOpen = myTasks.filter((t) => t.status !== 'done').length;
    const rate = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

    $('#kpiStrip').innerHTML = `
      <div class="kpi-card">
        <span class="kpi-icon indigo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>
        <div class="kpi-info"><span>Active Projects</span><b>${projects.length}</b></div>
      </div>
      <div class="kpi-card">
        <span class="kpi-icon amber"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></span>
        <div class="kpi-info"><span>My Open Tasks</span><b>${myOpen}</b></div>
      </div>
      <div class="kpi-card">
        <span class="kpi-icon emerald"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></span>
        <div class="kpi-info"><span>Completed Tasks</span><b>${doneTasks} / ${totalTasks}</b></div>
      </div>
      <div class="kpi-card">
        <span class="kpi-icon sky"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg></span>
        <div class="kpi-info"><span>Completion Rate</span><b>${rate}%</b></div>
      </div>`;
    renderProjectCards();
  } catch (e) { toast(e.message, true); }
}
