const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { ApiError, isDate, isHexColor, toId, paramId, textField, normalizeTags, publicUser } = require('../utils');
const { isMember, isOwner, memberIds, taskSelect, getTask, logActivity } = require('../services');
const rt = require('../realtime');
const { STATUSES, PRIORITIES } = require('../config');

router.use(auth);

// ---------- projects ----------
router.get('/', (req, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, u.name AS owner_name,
        (SELECT COUNT(*) FROM tasks WHERE project_id = p.id) AS task_count,
        (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'done') AS done_count,
        (SELECT COUNT(*) FROM project_members WHERE project_id = p.id) AS member_count
       FROM projects p
       JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ?
       JOIN users u ON u.id = p.owner_id
       ORDER BY p.id DESC`
    )
    .all(req.user.id);
  res.json({ projects: rows });
});

router.post('/', (req, res) => {
  const b = req.body || {};
  const name = textField(b.name, 'Project name', { max: 80, required: true });
  const description = textField(b.description, 'Description', { max: 2000 }) || '';
  const color = b.color && isHexColor(b.color) ? b.color.trim() : '#6366f1';

  const id = db.transaction(() => {
    const info = db
      .prepare('INSERT INTO projects (name, description, color, owner_id) VALUES (?,?,?,?)')
      .run(name, description, color, req.user.id);
    db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?,?,?)').run(info.lastInsertRowid, req.user.id, 'owner');
    return info.lastInsertRowid;
  })();

  logActivity(id, req.user.id, `created project "${name}"`);
  res.status(201).json({ project: db.prepare('SELECT * FROM projects WHERE id = ?').get(id) });
});

router.get('/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  if (!project) throw new ApiError(404, 'Project not found');
  if (!isMember(pid, req.user.id)) throw new ApiError(403, 'You do not have access to this project');
  const members = db
    .prepare(
      `SELECT u.id, u.name, u.email, pm.role FROM project_members pm
       JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ? ORDER BY (pm.role = 'owner') DESC, u.name`
    )
    .all(pid);
  const tasks = db.prepare(`${taskSelect} WHERE t.project_id = ? ORDER BY t.position, t.id`).all(pid);
  const activity = db
    .prepare(
      `SELECT a.*, u.name AS user_name FROM activity_logs a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.project_id = ? ORDER BY a.id DESC LIMIT 30`
    )
    .all(pid);
  res.json({ project, members, tasks, activity });
});

router.put('/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Only the project owner can edit project settings');
  const b = req.body || {};
  const name = textField(b.name, 'Project name', { max: 80 });
  if (name === '') throw new ApiError(400, 'Project name cannot be empty');
  const description = textField(b.description, 'Description', { max: 2000 });
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  const color = b.color !== undefined ? (isHexColor(b.color) ? b.color.trim() : p.color) : p.color;

  db.prepare('UPDATE projects SET name = ?, description = ?, color = ? WHERE id = ?').run(
    name ? name : p.name,
    description !== undefined ? description : p.description,
    color,
    pid
  );
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  const act = logActivity(pid, req.user.id, `updated project settings`);
  rt.emitProject(pid, 'project:updated', { project, activity: act }, req.user.id);
  res.json({ project });
});

router.delete('/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Only the project owner can delete this project');
  const members = memberIds(pid);
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  db.prepare('DELETE FROM projects WHERE id = ?').run(pid);
  rt.emitProject(pid, 'project:deleted', { projectId: pid }, req.user.id);
  rt.closeProjectRoom(pid);
  members.filter((m) => m !== req.user.id).forEach((m) => rt.notify(m, `Project "${p.name}" was deleted by ${req.user.name}`));
  res.json({ ok: true });
});

// ---------- members ----------
router.post('/:id/members', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Only the project owner can invite members');
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  if (!email) throw new ApiError(400, 'Email address is required');
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND is_active = 1').get(email);
  if (!user) throw new ApiError(404, 'No active user found with that email address');
  if (isMember(pid, user.id)) throw new ApiError(409, 'User is already a member of this project');
  db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?,?,?)').run(pid, user.id, 'member');
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  const act = logActivity(pid, req.user.id, `added ${user.name} to the project`);
  rt.notify(user.id, `${req.user.name} added you to project "${p.name}"`, pid, null);
  rt.emitProject(pid, 'members:changed', { activity: act }, req.user.id);
  res.status(201).json({ member: { ...publicUser(user), role: 'member' } });
});

router.delete('/:id/members/:userId', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  const uid = paramId(req.params.userId, 'User');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Only the project owner can remove members');
  if (uid === req.user.id) throw new ApiError(400, 'Project owner cannot remove themselves');
  if (!isMember(pid, uid)) throw new ApiError(404, 'User is not a member of this project');
  const target = db.prepare('SELECT name FROM users WHERE id = ?').get(uid);
  const proj = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  removeMember(pid, uid, req.user.id, `You were removed from project "${proj.name}"`, `removed ${target ? target.name : 'a member'} from the project`);
  res.json({ ok: true });
});

router.post('/:id/leave', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isMember(pid, req.user.id)) throw new ApiError(404, 'You are not a member of this project');
  if (isOwner(pid, req.user.id)) throw new ApiError(400, 'Project owner cannot leave; delete the project instead');
  removeMember(pid, req.user.id, req.user.id, null, 'left the project');
  res.json({ ok: true });
});

function removeMember(pid, uid, byUserId, message, logText) {
  db.transaction(() => {
    db.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?').run(pid, uid);
    db.prepare('UPDATE tasks SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?').run(pid, uid);
  })();
  const act = logText ? logActivity(pid, byUserId, logText) : null;
  rt.emitUser(uid, 'project:removed', { projectId: pid });
  rt.leaveProject(uid, pid);
  if (message) rt.notify(uid, message);
  rt.emitProject(pid, 'members:changed', { activity: act }, byUserId);
}

// ---------- tasks (under project) ----------
router.post('/:id/tasks', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!db.prepare('SELECT 1 FROM projects WHERE id = ?').get(pid)) throw new ApiError(404, 'Project not found');
  if (!isMember(pid, req.user.id)) throw new ApiError(403, 'Access denied');
  const b = req.body || {};
  const title = textField(b.title, 'Task title', { max: 150, required: true });
  const description = textField(b.description, 'Description', { max: 5000 }) || '';
  if (b.due_date && !isDate(b.due_date)) throw new ApiError(400, 'Due date must be formatted as YYYY-MM-DD');
  const status = STATUSES.includes(b.status) ? b.status : 'todo';
  const priority = PRIORITIES.includes(b.priority) ? b.priority : 'medium';
  const tags = normalizeTags(b.tags) || '';

  let assignee = null;
  if (b.assignee_id) {
    assignee = toId(b.assignee_id);
    if (!assignee || !isMember(pid, assignee)) throw new ApiError(400, 'Assignee must be a project member');
  }
  const maxPos = db.prepare('SELECT COALESCE(MAX(position), -1) AS m FROM tasks WHERE project_id = ? AND status = ?').get(pid, status).m;
  const info = db
    .prepare(
      `INSERT INTO tasks (project_id, title, description, status, priority, due_date, tags, assignee_id, created_by, position)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    )
    .run(pid, title, description, status, priority, b.due_date || null, tags, assignee, req.user.id, maxPos + 1);
  const task = getTask(info.lastInsertRowid);
  const act = logActivity(pid, req.user.id, `created task "${task.title}"`);
  if (assignee && assignee !== req.user.id)
    rt.notify(assignee, `${req.user.name} assigned you to "${task.title}"`, pid, task.id);
  rt.emitProject(pid, 'task:created', { task, activity: act }, req.user.id);
  res.status(201).json({ task });
});

module.exports = router;
