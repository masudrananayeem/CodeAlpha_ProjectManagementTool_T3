// ---------- API wrapper: timeout, auto-retry (GET), friendly errors, double-submit guard ----------
const API_TIMEOUT = 45000; // Render free plan cold start e 30-60s lage
let inflightWrites = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, method = 'GET', body) {
  const isRead = method === 'GET';
  const attempts = isRead ? 3 : 1; // shudhu GET retry hobe, jate kono write duibar na hoy
  if (!isRead) inflightWrites++;
  try {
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
      let data = {};
      try { data = await res.json(); } catch (e) { /* ignore */ }
      if (res.status === 401 && state.token) { logout(); throw new Error(data.error || 'Session expired'); }
      if (!res.ok) throw new Error(data.error || (res.status >= 500 ? 'Server error. Please try again.' : 'Request failed'));
      return data;
    }
  } finally {
    if (!isRead) { inflightWrites--; if (!inflightWrites) releaseForms(); }
  }
}

// Form submit e double click / double enter block kore
function releaseForms() { $$('form[data-busy]').forEach((f) => { delete f.dataset.busy; const b = f.querySelector('button[type=submit]'); if (b) b.disabled = false; }); }
document.addEventListener('submit', (e) => {
  const f = e.target;
  if (!(f instanceof HTMLFormElement)) return;
  if (f.dataset.busy) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  f.dataset.busy = '1';
  const b = f.querySelector('button[type=submit]');
  if (b) setTimeout(() => { if (f.dataset.busy) b.disabled = true; }, 0);
  setTimeout(() => { if (f.dataset.busy && !inflightWrites) releaseForms(); }, 1500); // validation fail / no request hole abar open
}, true);

// Offline / back online banner
(function () {
  const bar = document.createElement('div');
  bar.className = 'net-banner hidden'; bar.setAttribute('role', 'status');
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(bar));
  const show = (msg, ok) => { bar.textContent = msg; bar.classList.toggle('ok', !!ok); bar.classList.remove('hidden'); if (ok) setTimeout(() => bar.classList.add('hidden'), 2500); };
  window.addEventListener('offline', () => show('You are offline. Changes will not be saved until you reconnect.'));
  window.addEventListener('online', () => show('Back online', true));
  if (navigator.onLine === false) document.addEventListener('DOMContentLoaded', () => show('You are offline. Changes will not be saved until you reconnect.'));
})();
