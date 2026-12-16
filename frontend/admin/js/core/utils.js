const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const fmt = (s) => {
  if (!s) return '';
  const d = new Date(typeof s === 'string' && !s.includes('T') ? s.replace(' ', 'T') + 'Z' : s);
  return isNaN(d) ? s : d.toLocaleDateString([], { dateStyle: 'medium' });
};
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
function debounce(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function qs(obj) {
  const p = new URLSearchParams();
  Object.entries(obj || {}).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v); });
  const s = p.toString();
  return s ? '?' + s : '';
}
const getParams = () => new URLSearchParams(location.search);
function setParams(obj, push = true) {
  const p = getParams();
  Object.entries(obj).forEach(([k, v]) => { if (v === '' || v == null) p.delete(k); else p.set(k, v); });
  const s = p.toString();
  history[push ? 'pushState' : 'replaceState'](null, '', location.pathname + (s ? '?' + s : ''));
}
const intParam = (name, def) => { const n = parseInt(getParams().get(name), 10); return n > 0 ? n : def; };
