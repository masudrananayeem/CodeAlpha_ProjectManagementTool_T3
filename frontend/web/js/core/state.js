/* TaskFlow - Collaborative Project Management (Vanilla JS, MongoDB-ready) */
const API = (window.TASKFLOW_API || '') + '/api';
const COLUMNS = [
  { key: 'todo', label: 'To Do', color: '#64748b' },
  { key: 'inprogress', label: 'In Progress', color: '#3b82f6' },
  { key: 'review', label: 'Review', color: '#f59e0b' },
  { key: 'done', label: 'Done', color: '#10b981' },
];
const PROJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6'];

const state = {
  token: localStorage.getItem('tf_token'),
  user: (() => { try { return JSON.parse(localStorage.getItem('tf_user') || 'null'); } catch { return null; } })(),
  theme: localStorage.getItem('tf_theme') || 'light',
  socket: null,
  projectsCache: [],
  projectFilter: { search: '', role: 'all' },
  project: null, // { project, members, tasks, activity }
  onlineUserIds: [],
  filters: { search: '', priority: '', assignee: '' },
  showActivity: true,
  openTaskId: null,
  pendingTask: null,
  seq: 0,
  notifications: [],
  unread: 0,
};

const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');
