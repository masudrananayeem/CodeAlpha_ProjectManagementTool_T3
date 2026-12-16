// account.html - profile name + change password
if (requireLogin()) {
  initLayout('account');
  $('#accEmail').textContent = state.user.email;
  $('#accRole').textContent = state.user.role;
  $('#accAvatar').textContent = initials(state.user.name);
  $('#profForm').name.value = state.user.name;

  $('#profForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api('/auth/me', 'PUT', { name: e.target.name.value });
      state.user = d.user;
      localStorage.setItem('tf_user', JSON.stringify(d.user));
      $('#accAvatar').textContent = initials(d.user.name);
      $('.user-chip .avatar').textContent = initials(d.user.name);
      $('.user-name').textContent = d.user.name;
      toast('Profile updated');
    } catch (err) { toast(err.message, true); }
  };
  $('#pwForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/auth/password', 'PUT', Object.fromEntries(new FormData(e.target)));
      e.target.reset();
      toast('Password changed successfully');
    } catch (err) { toast(err.message, true); }
  };
}
