// login.html + register.html
if (!redirectIfLoggedIn()) {
  const form = $('#authForm');
  const isLogin = form.dataset.mode === 'login';
  const next = getParams().get('next');
  if (next) { // login <-> register link e "next" ferot dei
    $$('[data-keep-next]').forEach((a) => { a.href += '?next=' + encodeURIComponent(next); });
  }
  if (isLogin && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) $('#demoBox').classList.remove('hidden');

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    $('#authErr').textContent = '';
    try {
      const data = await api(isLogin ? '/auth/login' : '/auth/register', 'POST', Object.fromEntries(new FormData(form)));
      saveAuth(data);
      location.href = safeNext() || '/projects';
    } catch (err) {
      $('#authErr').textContent = err.message;
      btn.disabled = false;
    }
  };
}
