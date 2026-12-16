// ---------- Login ----------
function renderLogin() {
  root.innerHTML = `
    <div class="login-wrap">
      <div class="login">
        <h1>TaskFlow Admin</h1>
        <p>Sign in with an administrator account</p>
        <form id="lf">
          <label>Email</label><input name="email" type="email" placeholder="admin@taskflow.local" required />
          <label>Password</label><input name="password" type="password" required />
          <div class="error" id="err"></div>
          <button class="btn" type="submit">Sign In</button>
        </form>
      </div>
    </div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api('/auth/login', 'POST', Object.fromEntries(new FormData(e.target)));
      if (d.user.role !== 'admin') { $('#err').textContent = 'This account does not have administrator privileges'; return; }
      state.token = d.token; state.user = d.user;
      localStorage.setItem('tf_admin_token', d.token);
      localStorage.setItem('tf_admin_user', JSON.stringify(d.user));
      render();
    } catch (err) { $('#err').textContent = err.message; }
  };
}
