/* TaskFlow Admin Console - shared state + helpers (loaded on every admin page) */
const API = (window.TASKFLOW_API || '') + '/api';
const state = {
  token: localStorage.getItem('tf_admin_token'),
  user: (() => { try { return JSON.parse(localStorage.getItem('tf_admin_user') || 'null'); } catch { return null; } })(),
  theme: localStorage.getItem('tf_admin_theme') || 'light',
};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
