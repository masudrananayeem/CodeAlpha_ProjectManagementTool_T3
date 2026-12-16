// ---------- Dashboard ----------
async function dashboard() {
  try {
    const d = await api('/admin/stats');
    const t = d.totals;
    const stat = (n, l, bg, fg, svg) => `
      <div class="stat">
        <span class="stat-icon" style="background:${bg};color:${fg}">${svg}</span>
        <div><b>${n}</b><span>${l}</span></div>
      </div>`;
    const totalTasks = Math.max(1, t.tasks);
    const names = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
    const statusColors = { todo: '#64748b', inprogress: '#3b82f6', review: '#f59e0b', done: '#10b981' };
    const prios = { high: 'High', medium: 'Medium', low: 'Low' };
    const prioColors = { high: '#ef4444', medium: '#f59e0b', low: '#10b981' };

    $('#content').innerHTML = `
      <div class="main-head"><h2>System Overview</h2></div>
      <div class="stats">
        ${stat(t.users, 'Total Users', 'rgba(99,102,241,.14)', '#6366f1', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>')}
        ${stat(t.activeUsers, 'Active Users', 'rgba(16,185,129,.14)', '#10b981', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>')}
        ${stat(t.admins, 'Admins', 'rgba(139,92,246,.14)', '#8b5cf6', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>')}
        ${stat(t.projects, 'Projects', 'rgba(14,165,233,.14)', '#0ea5e9', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>')}
        ${stat(t.tasks, 'Total Tasks', 'rgba(245,158,11,.14)', '#f59e0b', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>')}
        ${stat(t.comments, 'Comments', 'rgba(236,72,153,.14)', '#ec4899', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>')}
      </div>
      <div class="two">
        <div class="panel"><h3>Tasks by Workflow Status</h3>
          ${Object.keys(names).map((k) => {
            const v = d.tasksByStatus[k] || 0;
            const pct = t.tasks ? Math.round((v / totalTasks) * 100) : 0;
            return `<div class="bar-row"><span class="lbl">${names[k]}</span><div class="bar"><div style="background:${statusColors[k]};width:${pct}%"></div></div><span class="val"><b>${v}</b> (${pct}%)</span></div>`;
          }).join('')}
        </div>
        <div class="panel"><h3>Tasks by Priority</h3>
          ${Object.keys(prios).map((k) => {
            const v = (d.tasksByPriority && d.tasksByPriority[k]) || 0;
            const pct = t.tasks ? Math.round((v / totalTasks) * 100) : 0;
            return `<div class="bar-row"><span class="lbl">${prios[k]}</span><div class="bar"><div style="background:${prioColors[k]};width:${pct}%"></div></div><span class="val"><b>${v}</b> (${pct}%)</span></div>`;
          }).join('')}
        </div>
      </div>
      <div class="two">
        <div class="panel"><h3>Newest Users</h3>${d.recentUsers.map((u) => `
          <div class="list-row">
            <div class="user-cell"><span class="avatar-sm">${esc(initials(u.name))}</span><span><b>${esc(u.name)}</b><br><small>${esc(u.email)}</small></span></div>
            <small>${fmt(u.created_at)}</small>
          </div>`).join('')}</div>
        <div class="panel"><h3>Newest Projects</h3>${d.recentProjects.length ? d.recentProjects.map((p) => `
          <div class="list-row">
            <div class="user-cell"><span class="avatar-sm" style="background:${esc(p.color || '#6366f1')}">${esc(initials(p.name))}</span><span><b>${esc(p.name)}</b><br><small>Owner: ${esc(p.owner_name)}</small></span></div>
            <small>${fmt(p.created_at)}</small>
          </div>`).join('') : '<div class="empty">No projects yet</div>'}</div>
      </div>`;
  } catch (e) { toast(e.message, true); }
}
