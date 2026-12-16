// ---------- Profile & Account Settings Modal ----------
function profileModal() {
  openModal(`
    <h3>Account Settings</h3>
    <p style="color:var(--muted);font-size:13.5px;margin-top:0">${esc(state.user.email)} &middot; Role: <b>${esc(state.user.role)}</b></p>
    <form id="profForm">
      <label>Display Name</label>
      <input name="name" required maxlength="80" value="${esc(state.user.name)}" />
      <div class="modal-actions" style="margin-top:12px">
        <button class="btn btn-sm" type="submit">Update Name</button>
      </div>
    </form>
    <hr style="border:0;border-top:1px solid var(--border);margin:18px 0" />
    <h4 style="margin:0 0 6px;font-size:15px">Change Password</h4>
    <form id="pwForm">
      <label>Current Password</label><input type="password" name="current_password" required />
      <label>New Password</label><input type="password" name="new_password" minlength="6" required />
      <div class="modal-actions">
        <button type="button" class="btn btn-light" id="closeProf">Close</button>
        <button class="btn" type="submit">Change Password</button>
      </div>
    </form>`);
  $('#closeProf').onclick = closeModal;
  $('#profForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api('/auth/me', 'PUT', { name: e.target.name.value });
      state.user = d.user;
      localStorage.setItem('tf_user', JSON.stringify(d.user));
      $('#userName').textContent = d.user.name;
      $('#userAvatar').textContent = initials(d.user.name);
      toast('Profile updated');
    } catch (err) { toast(err.message, true); }
  };
  $('#pwForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/auth/password', 'PUT', Object.fromEntries(new FormData(e.target)));
      toast('Password changed successfully');
      closeModal();
    } catch (err) { toast(err.message, true); }
  };
}
