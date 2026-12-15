const db = require('./db');

const isMember = (projectId, userId) =>
  !!db.prepare('SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?').get(projectId, userId);

const isOwner = (projectId, userId) =>
  !!db.prepare('SELECT 1 FROM projects WHERE id = ? AND owner_id = ?').get(projectId, userId);

const memberIds = (projectId) =>
  db.prepare('SELECT user_id FROM project_members WHERE project_id = ?').all(projectId).map((r) => r.user_id);

const taskSelect = `
  SELECT t.*, a.name AS assignee_name, c.name AS creator_name,
    (SELECT COUNT(*) FROM comments WHERE task_id = t.id) AS comment_count,
    (SELECT COUNT(*) FROM subtasks WHERE task_id = t.id) AS subtask_total,
    (SELECT COUNT(*) FROM subtasks WHERE task_id = t.id AND is_done = 1) AS subtask_done
  FROM tasks t
  LEFT JOIN users a ON a.id = t.assignee_id
  LEFT JOIN users c ON c.id = t.created_by`;

const getTask = (id) => db.prepare(`${taskSelect} WHERE t.id = ?`).get(id);

const getSubtasks = (taskId) =>
  db.prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY position, id').all(taskId);

const getComment = (id) =>
  db.prepare('SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?').get(id);

function logActivity(projectId, userId, action) {
  const info = db
    .prepare('INSERT INTO activity_logs (project_id, user_id, action) VALUES (?,?,?)')
    .run(projectId, userId || null, action);
  // Keep latest 100 logs per project
  db.prepare(
    'DELETE FROM activity_logs WHERE project_id = ? AND id NOT IN (SELECT id FROM activity_logs WHERE project_id = ? ORDER BY id DESC LIMIT 100)'
  ).run(projectId, projectId);
  return db
    .prepare('SELECT a.*, u.name AS user_name FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id WHERE a.id = ?')
    .get(info.lastInsertRowid);
}

module.exports = { isMember, isOwner, memberIds, taskSelect, getTask, getSubtasks, getComment, logActivity };
