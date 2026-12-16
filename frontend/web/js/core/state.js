/* TaskFlow web app - shared state + tiny helpers (loaded on every page) */
const API = (window.TASKFLOW_API || '') + '/api';
const COLUMNS = [
  { key: 'todo', label: 'To Do', color: '#64748b' },
  { key: 'inprogress', label: 'In Progress', color: '#3b82f6' },
  { key: 'review', label: 'Review', color: '#f59e0b' },
  { key: 'done', label: 'Done', color: '#10b981' },
];
const PROJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6'];
const COLUMN_PAGE = 20; // board column e ekbare koyta task dekhabe ("Show more" diye barbe)

const state = {
  token: localStorage.getItem('tf_token'),
  user: (() => { try { return JSON.parse(localStorage.getItem('tf_user') || 'null'); } catch { return null; } })(),
  theme: localStorage.getItem('tf_theme') || 'light',
  socket: null,
  project: null, // board page: { project, members, tasks, activity }
  onlineUserIds: [],
  filters: { search: '', priority: '', assignee: '' },
  colLimit: {},
  showActivity: window.matchMedia ? window.matchMedia('(min-width: 961px)').matches : true,
  openTaskId: null,
  notifications: [],
  unread: 0,
  seq: 0,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
