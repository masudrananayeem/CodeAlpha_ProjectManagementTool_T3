function applyTheme(t) {
  state.theme = t;
  localStorage.setItem('tf_admin_theme', t);
  document.documentElement.setAttribute('data-theme', t);
}
applyTheme(state.theme);

function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 3500);
}
