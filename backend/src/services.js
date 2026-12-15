// Shared database helpers (access check, task query)
const db = require('./db');

const isMember = (projectId, userId) =>
  !!db.prepare('SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?').get(projectId, userId);

const isOwner = (projectId, userId) =>
  !!db.prepare('SELECT 1 FROM projects WHERE id = ? AND owner_id = ?').get(projectId, userId);

const memberIds = (projectId) =>
  db.prepare('SELECT user_id FROM project_members WHERE project_id = ?').all(projectId).map((r) => r.user_id);

const taskSelect = `
  SELECT t.*, a.name AS assignee_name, c.name AS creator_name,
    (SELECT COUNT(*) FROM comments WHERE task_id = t.id) AS comment_count
  FROM tasks t
  LEFT JOIN users a ON a.id = t.assignee_id
  LEFT JOIN users c ON c.id = t.created_by`;

const getTask = (id) => db.prepare(`${taskSelect} WHERE t.id = ?`).get(id);

const getComment = (id) =>
  db.prepare('SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?').get(id);

module.exports = { isMember, isOwner, memberIds, taskSelect, getTask, getComment };
