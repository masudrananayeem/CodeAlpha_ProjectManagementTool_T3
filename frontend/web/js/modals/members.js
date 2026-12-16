// ---------- Members Modal ----------
function membersModal() {
  const { project, members } = state.project;
  const isOwner = String(project.owner_id) === String(state.user.id);
  openModal(`
    <h3>Project Team (${members.length})</h3>
    <div>${members.map((m) => `<div class="member-row">
      <span><b>${esc(m.name)}</b> <small style="color:var(--muted)">${esc(m.email)} ${m.role === 'owner' ? '(Owner)' : ''}</small></span>
      ${isOwner && m.role !== 'owner' ? `<button class="btn btn-danger btn-xs" data-rm="${esc(m.id)}">Remove</button>` : ''}
    </div>`).join('')}</div>
    ${isOwner ? `<form id="mForm"><label>Invite Member by Email</label><input type="email" name="email" placeholder="colleague@example.com" required />
      <div class="modal-actions"><button type="button" class="btn btn-light" id="closeM">Close</button><button class="btn" type="submit">Invite</button></div></form>`
      : '<div class="modal-actions"><button type="button" class="btn btn-light" id="closeM">Close</button></div>'}`);
  $('#closeM').onclick = closeModal;
  document.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
    try { await api(`/projects/${project.id}/members/${b.dataset.rm}`, 'DELETE'); await refreshProject(true); membersModal(); } catch (e) { toast(e.message, true); }
  }));
  const f = $('#mForm');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/projects/${project.id}/members`, 'POST', { email: f.email.value }); await refreshProject(true); membersModal(); toast('Member invited'); }
    catch (err) { toast(err.message, true); }
  };
}
