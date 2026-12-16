/* TaskFlow Admin Console (Vanilla JS, MongoDB-ready) */
const API = (window.TASKFLOW_API || '') + '/api';
const state = {
  token: localStorage.getItem('tf_admin_token'),
  user: (() => { try { return JSON.parse(localStorage.getItem('tf_admin_user') || 'null'); } catch { return null; } })(),
  theme: localStorage.getItem('tf_admin_theme') || 'light',
  view: 'dashboard',
  q: { users: '', projects: '' },
  page: { users: 1, projects: 1 },
};

const $ = (s, r = document) => r.querySelector(s);
const root = $('#root');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const fmt = (s) => {
  if (!s) return '';
  const d = new Date(typeof s === 'string' && !s.includes('T') ? s.replace(' ', 'T') + 'Z' : s);
  return isNaN(d) ? s : d.toLocaleDateString([], { dateStyle: 'medium' });
};
