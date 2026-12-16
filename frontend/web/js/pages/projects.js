// projects.html - paginated project list (server-side search / filter / paging)
if (requireLogin()) {
  initLayout('projects');
  const PAGE_SIZES = [12, 24, 48];
  const q = { page: intParam('page', 1), limit: intParam('limit', 12), q: getParams().get('q') || '', role: getParams().get('role') || 'all' };
  if (!PAGE_SIZES.includes(q.limit)) q.limit = 12;
  if (!['all', 'owned', 'shared'].includes(q.role)) q.role = 'all';
  let seq = 0;

  const firstName = (state.user.name || 'there').split(' ')[0];
  $('#welcomeName').textContent = 'Welcome back, ' + firstName;
  $('#newProject').onclick = () => projectModal();
  $('#projSearch').value = q.q;
  $$('#projTabs .proj-tab').forEach((b) => b.classList.toggle('active', b.dataset.role === q.role));

  const icon = (path, cls) => `<span class="kpi-icon ${cls}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${path}</svg></span>`;
  async function loadSummary() {
    try {
      const s = await api('/projects/summary');
      const rate = s.tasks ? Math.round((s.done / s.tasks) * 100) : 0;
      $('#kpiStrip').innerHTML = `
        <div class="kpi-card">${icon('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>', 'indigo')}<div class="kpi-info"><span>Active Projects</span><b>${s.projects}</b></div></div>
        <div class="kpi-card">${icon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', 'amber')}<div class="kpi-info"><span>My Open Tasks</span><b>${s.my_open_tasks}</b></div></div>
        <div class="kpi-card">${icon('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>', 'emerald')}<div class="kpi-info"><span>Completed Tasks</span><b>${s.done} / ${s.tasks}</b></div></div>
        <div class="kpi-card">${icon('<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>', 'sky')}<div class="kpi-info"><span>Completion Rate</span><b>${rate}%</b></div></div>`;
    } catch (e) { /* KPI fail hole list tao dekhabe */ }
  }

  function card(p) {
    const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
    const isOwn = String(p.owner_id) === String(state.user.id);
    const col = p.color || '#6366f1';
    return `<a class="project-card" href="/project?id=${esc(p.id)}" style="--proj-color:${esc(col)}">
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
    </a>`;
  }

  async function load() {
    const my = ++seq;
    const grid = $('#projGrid');
    grid.classList.add('loading');
    try {
      const d = await api('/projects' + qs({ page: q.page, limit: q.limit, q: q.q, role: q.role === 'all' ? '' : q.role }));
      if (my !== seq) return;
      grid.classList.remove('loading');
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      if (!d.projects.length) {
        const filtered = q.q || q.role !== 'all';
        grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${filtered ? 'No projects match your search or filter.' : 'No projects yet. Click <b>+ New Project</b> to create your first board.'}</div>`;
      } else grid.innerHTML = d.projects.map(card).join('');
      renderPager($('#projPager'), d, { noun: 'projects', limits: PAGE_SIZES, onPage: (n) => go({ page: n }, true), onLimit: (n) => go({ limit: n, page: 1 }) });
    } catch (e) { if (my === seq) { grid.classList.remove('loading'); grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${esc(e.message)}</div>`; } }
  }

  function go(patch, scroll) {
    Object.assign(q, patch);
    setParams({ page: q.page > 1 ? q.page : '', limit: q.limit !== 12 ? q.limit : '', q: q.q, role: q.role === 'all' ? '' : q.role });
    load();
    if (scroll) $('#projToolbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('#projSearch').oninput = debounce((e) => go({ q: e.target.value.trim(), page: 1 }), 300);
  $$('#projTabs .proj-tab').forEach((btn) => {
    btn.onclick = () => {
      $$('#projTabs .proj-tab').forEach((b) => b.classList.toggle('active', b === btn));
      go({ role: btn.dataset.role, page: 1 });
    };
  });
  window.addEventListener('popstate', () => {
    q.page = intParam('page', 1); q.limit = intParam('limit', 12); q.q = getParams().get('q') || ''; q.role = getParams().get('role') || 'all';
    $('#projSearch').value = q.q;
    $$('#projTabs .proj-tab').forEach((b) => b.classList.toggle('active', b.dataset.role === q.role));
    load();
  });

  loadSummary();
  load();
}
