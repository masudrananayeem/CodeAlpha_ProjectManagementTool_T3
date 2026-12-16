// ---------- Auth (session + page guards) ----------
function saveAuth(data) {
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('tf_token', data.token);
  localStorage.setItem('tf_user', JSON.stringify(data.user));
}
function logout() {
  localStorage.removeItem('tf_token');
  localStorage.removeItem('tf_user');
  state.token = null; state.user = null;
  if (state.socket) { state.socket.disconnect(); state.socket = null; }
  location.href = '/login';
}
function safeNext() {
  const n = getParams().get('next');
  return n && n.startsWith('/') && !n.startsWith('//') ? n : null;
}
// Login charha page e dhukle login e pathai (login howar por ager page e ferot ashe)
function requireLogin() {
  if (state.token && state.user) return true;
  location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
  return false;
}
function redirectIfLoggedIn() {
  if (state.token && state.user) { location.replace(safeNext() || '/projects'); return true; }
  return false;
}
