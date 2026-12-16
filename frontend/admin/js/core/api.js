async function api(path, method = 'GET', body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.token) { logout(); throw new Error(data.error || 'Session expired'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function logout() {
  localStorage.removeItem('tf_admin_token');
  localStorage.removeItem('tf_admin_user');
  state.token = null; state.user = null;
  location.href = '/admin/login';
}
// Admin na hole login page e pathai
function requireAdmin() {
  if (state.token && state.user && state.user.role === 'admin') return true;
  location.replace('/admin/login');
  return false;
}
