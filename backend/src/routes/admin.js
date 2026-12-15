const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { auth, adminOnly } = require('../middleware/auth');
const { ApiError, isStr, paramId, textField, pageParams, likeTerm } = require('../utils');
const { memberIds } = require('../services');
const rt = require('../realtime');
const { ROLES } = require('../config');

router.use(auth, adminOnly);

const count = (sql, ...args) => db.prepare(sql).get(...args).c;

// ---------- dashboard ----------
router.get('/stats', (req, res) => {
  const byStatus = Object.fromEntries(
    db.prepare('SELECT status, COUNT(*) AS c FROM tasks GROUP BY status').all().map((r) => [r.status, r.c])
  );
  const byPriority = Object.fromEntries(
    db.prepare('SELECT priority, COUNT(*) AS c FROM tasks GROUP BY priority').all().map((r) => [r.priority, r.c])
  );
  res.json({
    totals: {
      users: count('SELECT COUNT(*) AS c FROM users'),
      activeUsers: count('SELECT COUNT(*) AS c FROM users WHERE is_active = 1'),
      admins: count("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'"),
      projects: count('SELECT COUNT(*) AS c FROM projects'),
      tasks: count('SELECT COUNT(*) AS c FROM tasks'),
      comments: count('SELECT COUNT(*) AS c FROM comments'),
    },
    tasksByStatus: { todo: 0, inprogress: 0, review: 0, done: 0, ...byStatus },
    tasksByPriority: { low: 0, medium: 0, high: 0, ...byPriority },
    recentUsers: db.prepare('SELECT id, name, email, role, is_active, created_at FROM users ORDER BY id DESC LIMIT 5').all(),
    recentProjects: db
      .prepare('SELECT p.id, p.name, p.created_at, u.name AS owner_name FROM projects p JOIN users u ON u.id = p.owner_id ORDER BY p.id DESC LIMIT 5')
      .all(),
  });
});

// ---------- users ----------
router.get('/users', (req, res) => {
  const { limit, page, offset } = pageParams(req.query);
  const q = likeTerm(req.query.q);
  const where = "WHERE (u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')";
  const total = count(`SELECT COUNT(*) AS c FROM users u ${where}`, q, q);
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.is_active, u.created_at,
        (SELECT COUNT(*) FROM project_members WHERE user_id = u.id) AS project_count,
        (SELECT COUNT(*) FROM tasks WHERE assignee_id = u.id) AS task_count
       FROM users u ${where} ORDER BY u.id DESC LIMIT ? OFFSET ?`
    )
    .all(q, q, limit, offset);
  res.json({ users, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.patch('/users/:id', (req, res) => {
  const id = paramId(req.params.id, 'User');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) throw new ApiError(404, 'User not found');
  const b = req.body || {};
  const name = textField(b.name, 'Name', { max: 80 });
  if (name === '') throw new ApiError(400, 'Name cannot be empty');
  let role = user.role;
  let active = user.is_active;
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role)) throw new ApiError(400, 'Invalid role');
    role = b.role;
  }
  if (b.is_active !== undefined) active = b.is_active ? 1 : 0;
  if (id === req.user.id && (role !== user.role || active !== user.is_active))
    throw new ApiError(400, 'You cannot change your own role or active status');
  db.prepare('UPDATE users SET name = ?, role = ?, is_active = ? WHERE id = ?').run(name || user.name, role, active, id);
  if (!active) rt.disconnectUser(id);
  const updated = db.prepare('SELECT id, name, email, role, is_active, created_at FROM users WHERE id = ?').get(id);
  res.json({ user: updated });
});

router.post('/users/:id/reset-password', (req, res) => {
  const id = paramId(req.params.id, 'User');
  const pw = (req.body || {}).new_password;
  if (!isStr(pw) || pw.length < 6 || pw.length > 100) throw new ApiError(400, 'Password must be between 6 and 100 characters');
  const r = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(pw, 10), id);
  if (!r.changes) throw new ApiError(404, 'User not found');
  res.json({ ok: true });
});

router.delete('/users/:id', (req, res) => {
  const id = paramId(req.params.id, 'User');
  if (id === req.user.id) throw new ApiError(400, 'You cannot delete your own account');
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) throw new ApiError(404, 'User not found');
  const owned = db.prepare('SELECT id, name FROM projects WHERE owner_id = ?').all(id);
  const toNotify = owned.map((p) => ({ p, members: memberIds(p.id).filter((m) => m !== id) }));
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  rt.disconnectUser(id);
  toNotify.forEach(({ p, members }) => {
    rt.emitProject(p.id, 'project:deleted', { projectId: p.id }, req.user.id);
    rt.closeProjectRoom(p.id);
    members.forEach((m) => rt.notify(m, `Project "${p.name}" was deleted`));
  });
  res.json({ ok: true });
});

// ---------- projects ----------
router.get('/projects', (req, res) => {
  const { limit, page, offset } = pageParams(req.query);
  const q = likeTerm(req.query.q);
  const where = "WHERE p.name LIKE ? ESCAPE '\\'";
  const total = count(`SELECT COUNT(*) AS c FROM projects p ${where}`, q);
  const projects = db
    .prepare(
      `SELECT p.*, u.name AS owner_name, u.email AS owner_email,
        (SELECT COUNT(*) FROM tasks WHERE project_id = p.id) AS task_count,
        (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'done') AS done_count,
        (SELECT COUNT(*) FROM project_members WHERE project_id = p.id) AS member_count
       FROM projects p JOIN users u ON u.id = p.owner_id ${where} ORDER BY p.id DESC LIMIT ? OFFSET ?`
    )
    .all(q, limit, offset);
  res.json({ projects, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/projects/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  const project = db.prepare('SELECT p.*, u.name AS owner_name FROM projects p JOIN users u ON u.id = p.owner_id WHERE p.id = ?').get(pid);
  if (!project) throw new ApiError(404, 'Project not found');
  const members = db
    .prepare('SELECT u.id, u.name, u.email, pm.role FROM project_members pm JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ? ORDER BY u.name')
    .all(pid);
  const tasks = db
    .prepare(
      `SELECT t.id, t.title, t.status, t.priority, t.due_date, a.name AS assignee_name,
        (SELECT COUNT(*) FROM comments WHERE task_id = t.id) AS comment_count
       FROM tasks t LEFT JOIN users a ON a.id = t.assignee_id WHERE t.project_id = ? ORDER BY t.status, t.position, t.id`
    )
    .all(pid);
  res.json({ project, members, tasks });
});

router.delete('/projects/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  if (!p) throw new ApiError(404, 'Project not found');
  const members = memberIds(pid);
  db.prepare('DELETE FROM projects WHERE id = ?').run(pid);
  rt.emitProject(pid, 'project:deleted', { projectId: pid }, req.user.id);
  rt.closeProjectRoom(pid);
  members.forEach((m) => rt.notify(m, `Administrator deleted project "${p.name}"`));
  res.json({ ok: true });
});

module.exports = router;
