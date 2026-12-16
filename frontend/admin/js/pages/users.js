// users.html
if (requireAdmin()) {
  renderShell('users');
  const SIZES = [10, 20, 50, 100];
  const DEF = { limit: 20, page: 1, q: '', role: '', status: '' };
  const q = pageState(DEF, SIZES);
  let seq = 0;

  $('#content').innerHTML = `
    <div class="main-head"><h2>User Management</h2></div>
    <div class="toolbar" id="toolbar">
      <input id="search" type="search" placeholder="Search by name or email..." aria-label="Search users" />
      <select id="fRole" aria-label="Role"><option value="">All roles</option><option value="admin">Admins</option><option value="user">Users</option></select>
      <select id="fStatus" aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option></select>
    </div>
    <div id="list"></div><div id="pager"></div>`;
  const sync = () => { $('#search').value = q.q; $('#fRole').value = q.role; $('#fStatus').value = q.status; };
  sync();

  async function load() {
    const my = ++seq;
    const list = $('#list');
    list.classList.add('loading');
    try {
      const d = await api('/admin/users' + qs({ q: q.q, role: q.role, status: q.status, page: q.page, limit: q.limit }));
      if (my !== seq) return;
      list.classList.remove('loading');
      if (d.page !== q.page) { q.page = d.page; setParams({ page: q.page > 1 ? q.page : '' }, false); }
      list.innerHTML = `<div class="table-wrap"><table class="responsive-table">
        <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Projects</th><th>Tasks</th><th>Joined</th><th>Actions</th></tr></thead>
        <tbody>${d.users.length ? d.users.map((u) => {
          const me = String(u.id) === String(state.user.id);
          return `<tr>
            <td data-label="User"><div class="user-cell"><span class="avatar-sm">${esc(initials(u.name))}</span><b>${esc(u.name)}</b></div></td>
            <td data-label="Email">${esc(u.email)}</td>
            <td data-label="Role"><span class="pill ${esc(u.role)}">${esc(u.role)}</span></td>
            <td data-label="Status"><span class="pill ${u.is_active ? 'ok' : 'off'}">${u.is_active ? 'Active' : 'Suspended'}</span></td>
            <td data-label="Projects">${u.project_count}</td><td data-label="Tasks">${u.task_count}</td><td data-label="Joined">${fmt(u.created_at)}</td>
            <td data-label="Actions"><div class="actions">${me ? '<small style="color:var(--muted)">(Current user)</small>' : `
              <button class="btn btn-light btn-sm" data-act="role" data-id="${esc(u.id)}" data-role="${esc(u.role)}">${u.role === 'admin' ? 'Demote' : 'Make Admin'}</button>
              <button class="btn btn-light btn-sm" data-act="active" data-id="${esc(u.id)}" data-active="${u.is_active}">${u.is_active ? 'Suspend' : 'Activate'}</button>
              <button class="btn btn-light btn-sm" data-act="pw" data-id="${esc(u.id)}">Reset PW</button>
              <button class="btn btn-danger btn-sm" data-act="del" data-id="${esc(u.id)}" data-name="${esc(u.name)}">Delete</button>`}</div></td></tr>`;
        }).join('') : '<tr class="empty-row"><td colspan="8" class="empty">No matching users found</td></tr>'}</tbody>
      </table></div>`;
      $$('[data-act]', list).forEach((b) => (b.onclick = () => userAction(b.dataset)));
      renderPager($('#pager'), d, { noun: 'users', limits: SIZES, onPage: (n) => go({ page: n }, true), onLimit: (n) => go({ limit: n, page: 1 }) });
    } catch (e) { if (my === seq) { list.classList.remove('loading'); toast(e.message, true); } }
  }

  function go(patch, scroll) {
    Object.assign(q, patch);
    pushState(q, DEF);
    load();
    if (scroll) $('#toolbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function userAction(d) {
    try {
      if (d.act === 'role') await api('/admin/users/' + d.id, 'PATCH', { role: d.role === 'admin' ? 'user' : 'admin' });
      else if (d.act === 'active') await api('/admin/users/' + d.id, 'PATCH', { is_active: d.active !== '1' && d.active !== 'true' ? true : false });
      else if (d.act === 'pw') {
        const pw = prompt('Enter new password (minimum 6 characters):');
        if (!pw) return;
        await api(`/admin/users/${d.id}/reset-password`, 'POST', { new_password: pw });
        toast('Password reset successfully'); return;
      } else if (d.act === 'del') {
        if (!confirm(`Delete user "${d.name}"? All projects owned by this user will also be deleted.`)) return;
        await api('/admin/users/' + d.id, 'DELETE');
      }
      toast('Updated successfully'); load();
    } catch (e) { toast(e.message, true); }
  }

  $('#search').oninput = debounce((e) => go({ q: e.target.value.trim(), page: 1 }));
  $('#fRole').onchange = (e) => go({ role: e.target.value, page: 1 });
  $('#fStatus').onchange = (e) => go({ status: e.target.value, page: 1 });
  window.addEventListener('popstate', () => { Object.assign(q, pageState(DEF, SIZES)); sync(); load(); });
  load();
}
