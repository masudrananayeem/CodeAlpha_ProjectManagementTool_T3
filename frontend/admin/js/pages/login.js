// login.html
if (state.token && state.user && state.user.role === 'admin') location.replace('/admin/');
else {
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; $('#err').textContent = '';
    try {
      const d = await api('/auth/login', 'POST', Object.fromEntries(new FormData(e.target)));
      if (d.user.role !== 'admin') { $('#err').textContent = 'This account does not have administrator privileges'; btn.disabled = false; return; }
      state.token = d.token; state.user = d.user;
      localStorage.setItem('tf_admin_token', d.token);
      localStorage.setItem('tf_admin_user', JSON.stringify(d.user));
      location.href = '/admin/';
    } catch (err) { $('#err').textContent = err.message; btn.disabled = false; }
  };
}
