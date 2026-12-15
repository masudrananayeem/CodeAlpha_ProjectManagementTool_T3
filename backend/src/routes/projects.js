const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { ApiError, isStr, isDate, toId, paramId, textField, publicUser } = require('../utils');
const { isMember, isOwner, memberIds, taskSelect, getTask } = require('../services');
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
  const name = textField(req.body && req.body.name, 'Project name', { max: 80, required: true });
  const description = textField(req.body && req.body.description, 'Description', { max: 2000 }) || '';
  const id = db.transaction(() => {
    const info = db.prepare('INSERT INTO projects (name, description, owner_id) VALUES (?,?,?)').run(name, description, req.user.id);
    db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?,?,?)').run(info.lastInsertRowid, req.user.id, 'owner');
    return info.lastInsertRowid;
  })();
  res.status(201).json({ project: db.prepare('SELECT * FROM projects WHERE id = ?').get(id) });
});

router.get('/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  if (!project) throw new ApiError(404, 'Project paoa jay nai');
  if (!isMember(pid, req.user.id)) throw new ApiError(403, 'Ei project e tomar access nai');
  const members = db
    .prepare(
      `SELECT u.id, u.name, u.email, pm.role FROM project_members pm
       JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ? ORDER BY u.name`
    )
    .all(pid);
  const tasks = db.prepare(`${taskSelect} WHERE t.project_id = ? ORDER BY t.position, t.id`).all(pid);
  res.json({ project, members, tasks });
});

router.put('/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Shudhu owner edit korte pare');
  const name = textField(req.body && req.body.name, 'Project name', { max: 80 });
  const description = textField(req.body && req.body.description, 'Description', { max: 2000 });
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  db.prepare('UPDATE projects SET name = ?, description = ? WHERE id = ?').run(
    name ? name : p.name,
    description !== undefined ? description : p.description,
    pid
  );
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  rt.emitProject(pid, 'project:updated', { project }, req.user.id);
  res.json({ project });
});

router.delete('/:id', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Shudhu owner delete korte pare');
  const members = memberIds(pid);
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  db.prepare('DELETE FROM projects WHERE id = ?').run(pid);
  rt.emitProject(pid, 'project:deleted', { projectId: pid }, req.user.id);
  rt.closeProjectRoom(pid);
  members.filter((m) => m !== req.user.id).forEach((m) => rt.notify(m, `Project "${p.name}" delete kora hoyeche`));
  res.json({ ok: true });
});

// ---------- members ----------
router.post('/:id/members', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Shudhu owner member add korte pare');
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND is_active = 1').get(email);
  if (!user) throw new ApiError(404, 'Ei email e kono user nai. Age register korte bolo');
  if (isMember(pid, user.id)) throw new ApiError(409, 'User already member');
  db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?,?,?)').run(pid, user.id, 'member');
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  rt.notify(user.id, `${req.user.name} tomake "${p.name}" project e add koreche`, pid, null);
  rt.emitProject(pid, 'members:changed', {}, req.user.id);
  res.status(201).json({ member: { ...publicUser(user), role: 'member' } });
});

router.delete('/:id/members/:userId', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  const uid = paramId(req.params.userId, 'User');
  if (!isOwner(pid, req.user.id)) throw new ApiError(403, 'Shudhu owner member remove korte pare');
  if (uid === req.user.id) throw new ApiError(400, 'Owner nijeke remove korte parbe na');
  if (!isMember(pid, uid)) throw new ApiError(404, 'Ei user project er member noy');
  removeMember(pid, uid, req.user.id, `Tomake "${db.prepare('SELECT name FROM projects WHERE id = ?').get(pid).name}" project theke remove kora hoyeche`);
  res.json({ ok: true });
});

// member nijei project chhere dite pare
router.post('/:id/leave', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!isMember(pid, req.user.id)) throw new ApiError(404, 'Tumi ei project er member noy');
  if (isOwner(pid, req.user.id)) throw new ApiError(400, 'Owner project chhaarte parbe na, delete korte paro');
  removeMember(pid, req.user.id, req.user.id, null);
  res.json({ ok: true });
});

function removeMember(pid, uid, byUserId, message) {
  db.transaction(() => {
    db.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?').run(pid, uid);
    db.prepare('UPDATE tasks SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?').run(pid, uid);
  })();
  rt.emitUser(uid, 'project:removed', { projectId: pid });
  rt.leaveProject(uid, pid); // removed user ar ei project er live event pabe na
  if (message) rt.notify(uid, message);
  rt.emitProject(pid, 'members:changed', {}, byUserId);
}

// ---------- tasks (project er under) ----------
router.post('/:id/tasks', (req, res) => {
  const pid = paramId(req.params.id, 'Project');
  if (!db.prepare('SELECT 1 FROM projects WHERE id = ?').get(pid)) throw new ApiError(404, 'Project paoa jay nai');
  if (!isMember(pid, req.user.id)) throw new ApiError(403, 'Access nai');
  const b = req.body || {};
  const title = textField(b.title, 'Task title', { max: 150, required: true });
  const description = textField(b.description, 'Description', { max: 5000 }) || '';
  if (b.due_date && !isDate(b.due_date)) throw new ApiError(400, 'Due date valid noy (YYYY-MM-DD)');
  const status = STATUSES.includes(b.status) ? b.status : 'todo';
  const priority = PRIORITIES.includes(b.priority) ? b.priority : 'medium';
  let assignee = null;
  if (b.assignee_id) {
    assignee = toId(b.assignee_id);
    if (!assignee || !isMember(pid, assignee)) throw new ApiError(400, 'Assignee project er member noy');
  }
  const maxPos = db.prepare('SELECT COALESCE(MAX(position), -1) AS m FROM tasks WHERE project_id = ? AND status = ?').get(pid, status).m;
  const info = db
    .prepare(
      `INSERT INTO tasks (project_id, title, description, status, priority, due_date, assignee_id, created_by, position)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(pid, title, description, status, priority, b.due_date || null, assignee, req.user.id, maxPos + 1);
  const task = getTask(info.lastInsertRowid);
  if (assignee && assignee !== req.user.id)
    rt.notify(assignee, `${req.user.name} tomake "${task.title}" task assign koreche`, pid, task.id);
  rt.emitProject(pid, 'task:created', { task }, req.user.id);
  res.status(201).json({ task });
});

module.exports = router;
