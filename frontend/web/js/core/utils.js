// ---------- Utils ----------
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(typeof s === 'string' && !s.includes('T') ? s.replace(' ', 'T') + 'Z' : s);
  return isNaN(d) ? s : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
function todayStr() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}
function toast(msg, isErr) {
  const t = document.createElement('div');
  t.className = 'toast' + (isErr ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4000);
}
function debounce(fn, ms = 300) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
// Query string helper: qs({page:2, q:''}) -> "?page=2"  (faka value bad)
function qs(obj) {
  const p = new URLSearchParams();
  Object.entries(obj || {}).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v); });
  const s = p.toString();
  return s ? '?' + s : '';
}
// URL e page/search/filter rakhi, jate refresh / back / share korleo same page dekhay
const getParams = () => new URLSearchParams(location.search);
function setParams(obj, push = true) {
  const p = getParams();
  Object.entries(obj).forEach(([k, v]) => { if (v === '' || v == null) p.delete(k); else p.set(k, v); });
  const s = p.toString();
  history[push ? 'pushState' : 'replaceState'](null, '', location.pathname + (s ? '?' + s : ''));
}
const intParam = (name, def) => { const n = parseInt(getParams().get(name), 10); return n > 0 ? n : def; };
