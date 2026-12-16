const API_TIMEOUT = 45000; // Render free plan cold start e 30-60s lage
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, method = 'GET', body) {
  const isRead = method === 'GET';
  const attempts = isRead ? 3 : 1; // shudhu GET retry hobe
  for (let i = 1; i <= attempts; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT);
    let res;
    try {
      res = await fetch(API + path, {
        method,
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      clearTimeout(timer);
      if (i < attempts) { await sleep(600 * i); continue; }
      throw new Error(e.name === 'AbortError'
        ? 'The server took too long to respond. Please try again.'
        : navigator.onLine === false ? 'You are offline. Check your internet connection.' : 'Cannot reach the server. Please try again in a moment.');
    }
    clearTimeout(timer);
    if (isRead && [502, 503, 504].includes(res.status) && i < attempts) { await sleep(800 * i); continue; }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && state.token) { logout(); throw new Error(data.error || 'Session expired'); }
    if (!res.ok) throw new Error(data.error || (res.status >= 500 ? 'Server error. Please try again.' : 'Request failed'));
    return data;
  }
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
