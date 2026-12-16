// ---------- Users ----------
async function users() {
  try {
    const d = await api(`/admin/users?q=${encodeURIComponent(state.q.users)}&page=${state.page.users}`);
    $('#content').innerHTML = `<div class="main-head"><h2>User Management</h2></div>${toolbar('users', 'Search by name or email...')}
      <div class="table-wrap"><table>
        <tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Projects</th><th>Tasks</th><th>Joined</th><th>Actions</th></tr>
        ${d.users.length ? d.users.map((u) => {
          const me = String(u.id) === String(state.user.id);
          return `<tr>
            <td><div class="user-cell"><span class="avatar-sm">${esc(initials(u.name))}</span><b>${esc(u.name)}</b></div></td>
            <td>${esc(u.email)}</td>
            <td><span class="pill ${u.role}">${u.role}</span></td>
            <td><span class="pill ${u.is_active ? 'ok' : 'off'}">${u.is_active ? 'Active' : 'Suspended'}</span></td>
            <td>${u.project_count}</td><td>${u.task_count}</td><td>${fmt(u.created_at)}</td>
            <td><div class="actions">${me ? '<small style="color:var(--muted)">(Current user)</small>' : `
              <button class="btn btn-light btn-sm" data-act="role" data-id="${esc(u.id)}" data-role="${u.role}">${u.role === 'admin' ? 'Demote' : 'Make Admin'}</button>
              <button class="btn btn-light btn-sm" data-act="active" data-id="${esc(u.id)}" data-active="${u.is_active}">${u.is_active ? 'Suspend' : 'Activate'}</button>
              <button class="btn btn-light btn-sm" data-act="pw" data-id="${esc(u.id)}">Reset PW</button>
              <button class="btn btn-danger btn-sm" data-act="del" data-id="${esc(u.id)}" data-name="${esc(u.name)}">Delete</button>`}</div></td></tr>`;
        }).join('') : '<tr><td colspan="8" class="empty">No matching users found</td></tr>'}
      </table></div>${pager('users', d)}`;
    bindSearch('users'); bindPager('users', d);
    root.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => userAction(b.dataset)));
  } catch (e) { toast(e.message, true); }
}

async function userAction(d) {
  try {
    if (d.act === 'role') await api('/admin/users/' + d.id, 'PATCH', { role: d.role === 'admin' ? 'user' : 'admin' });
    else if (d.act === 'active') await api('/admin/users/' + d.id, 'PATCH', { is_active: d.active !== '1' });
    else if (d.act === 'pw') {
      const pw = prompt('Enter new password (minimum 6 characters):');
      if (!pw) return;
      await api(`/admin/users/${d.id}/reset-password`, 'POST', { new_password: pw });
      toast('Password reset successfully'); return;
    } else if (d.act === 'del') {
      if (!confirm(`Delete user "${d.name}"? All projects owned by this user will also be deleted.`)) return;
      await api('/admin/users/' + d.id, 'DELETE');
    }
    toast('Updated successfully'); users();
  } catch (e) { toast(e.message, true); }
}
