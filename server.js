const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const db = require('./db');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production';
const STATUSES = ['todo', 'inprogress', 'review', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
const signToken = (user) =>
  jwt.sign({ id: user.id, name: user.name, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

const isStr = (v) => typeof v === 'string';
const isDate = (v) => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v));
// positive integer id from a route param / body value, otherwise null
const toId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Login korte hobe' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (e) {
    res.status(401).json({ error: 'Token invalid ba expired' });
  }
}

const isMember = (projectId, userId) =>
  !!db
    .prepare('SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?')
    .get(projectId, userId);

const isOwner = (projectId, userId) =>
  !!db.prepare('SELECT 1 FROM projects WHERE id = ? AND owner_id = ?').get(projectId, userId);

const memberIds = (projectId) =>
  db
    .prepare('SELECT user_id FROM project_members WHERE project_id = ?')
    .all(projectId)
    .map((r) => r.user_id);

const taskSelect = `
  SELECT t.*, a.name AS assignee_name, c.name AS creator_name,
    (SELECT COUNT(*) FROM comments WHERE task_id = t.id) AS comment_count
  FROM tasks t
  LEFT JOIN users a ON a.id = t.assignee_id
  LEFT JOIN users c ON c.id = t.created_by`;

const getTask = (id) => db.prepare(`${taskSelect} WHERE t.id = ?`).get(id);

function notify(userId, message, projectId, taskId) {
  const info = db
    .prepare('INSERT INTO notifications (user_id, message, project_id, task_id) VALUES (?,?,?,?)')
    .run(userId, message, projectId || null, taskId || null);
  const n = db.prepare('SELECT * FROM notifications WHERE id = ?').get(info.lastInsertRowid);
  io.to(`user:${userId}`).emit('notification', n);
}

function emitProject(projectId, event, payload, exceptUserId) {
  io.to(`project:${projectId}`).emit(event, { ...payload, by: exceptUserId || null });
}

// ---------- auth ----------
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!isStr(name) || !name.trim() || !isStr(email) || !isStr(password) || !password)
    return res.status(400).json({ error: 'Name, email ar password dorkar' });
  if (password.length < 6) return res.status(400).json({ error: 'Password minimum 6 character hote hobe' });
  const mail = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(mail)) return res.status(400).json({ error: 'Email valid noy' });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(mail))
    return res.status(409).json({ error: 'Ei email diye already account ache' });
  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare('INSERT INTO users (name, email, password_hash) VALUES (?,?,?)')
    .run(String(name).trim(), mail, hash);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!isStr(email) || !isStr(password) || !email || !password)
    return res.status(400).json({ error: 'Email ar password dorkar' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash))
    return res.status(401).json({ error: 'Email ba password vul' });
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get('/api/auth/me', auth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(401).json({ error: 'User paoa jay nai' });
  res.json({ user: publicUser(user) });
});

// ---------- projects ----------
app.get('/api/projects', auth, (req, res) => {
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

app.post('/api/projects', auth, (req, res) => {
  const { name, description } = req.body || {};
  if (!isStr(name) || !name.trim()) return res.status(400).json({ error: 'Project name dorkar' });
  if (description !== undefined && description !== null && !isStr(description))
    return res.status(400).json({ error: 'Description text hote hobe' });
  const create = db.transaction(() => {
    const info = db
      .prepare('INSERT INTO projects (name, description, owner_id) VALUES (?,?,?)')
      .run(name.trim(), description || '', req.user.id);
    db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?,?,?)').run(
      info.lastInsertRowid,
      req.user.id,
      'owner'
    );
    return info.lastInsertRowid;
  });
  const id = create();
  res.status(201).json({ project: db.prepare('SELECT * FROM projects WHERE id = ?').get(id) });
});

app.get('/api/projects/:id', auth, (req, res) => {
  const pid = Number(req.params.id);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  if (!project) return res.status(404).json({ error: 'Project paoa jay nai' });
  if (!isMember(pid, req.user.id)) return res.status(403).json({ error: 'Ei project e tomar access nai' });
  const members = db
    .prepare(
      `SELECT u.id, u.name, u.email, pm.role FROM project_members pm
       JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ? ORDER BY u.name`
    )
    .all(pid);
  const tasks = db.prepare(`${taskSelect} WHERE t.project_id = ? ORDER BY t.position, t.id`).all(pid);
  res.json({ project, members, tasks });
});

app.put('/api/projects/:id', auth, (req, res) => {
  const pid = Number(req.params.id);
  if (!isOwner(pid, req.user.id)) return res.status(403).json({ error: 'Shudhu owner edit korte pare' });
  const { name, description } = req.body || {};
  if (name !== undefined && !isStr(name)) return res.status(400).json({ error: 'Project name text hote hobe' });
  if (description !== undefined && description !== null && !isStr(description))
    return res.status(400).json({ error: 'Description text hote hobe' });
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  db.prepare('UPDATE projects SET name = ?, description = ? WHERE id = ?').run(
    name && name.trim() ? name.trim() : p.name,
    description !== undefined ? description || '' : p.description,
    pid
  );
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid);
  emitProject(pid, 'project:updated', { project }, req.user.id);
  res.json({ project });
});

app.delete('/api/projects/:id', auth, (req, res) => {
  const pid = Number(req.params.id);
  if (!isOwner(pid, req.user.id)) return res.status(403).json({ error: 'Shudhu owner delete korte pare' });
  const members = memberIds(pid);
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  db.prepare('DELETE FROM projects WHERE id = ?').run(pid);
  emitProject(pid, 'project:deleted', { projectId: pid }, req.user.id);
  io.in(`project:${pid}`).socketsLeave(`project:${pid}`);
  members.filter((m) => m !== req.user.id).forEach((m) => notify(m, `Project "${p.name}" delete kora hoyeche`, null, null));
  res.json({ ok: true });
});

app.post('/api/projects/:id/members', auth, (req, res) => {
  const pid = Number(req.params.id);
  if (!isOwner(pid, req.user.id)) return res.status(403).json({ error: 'Shudhu owner member add korte pare' });
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return res.status(404).json({ error: 'Ei email e kono user nai. Age register korte bolo' });
  if (isMember(pid, user.id)) return res.status(409).json({ error: 'User already member' });
  db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?,?,?)').run(pid, user.id, 'member');
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  notify(user.id, `${req.user.name} tomake "${p.name}" project e add koreche`, pid, null);
  emitProject(pid, 'members:changed', {}, req.user.id);
  res.status(201).json({ member: { ...publicUser(user), role: 'member' } });
});

app.delete('/api/projects/:id/members/:userId', auth, (req, res) => {
  const pid = Number(req.params.id);
  const uid = Number(req.params.userId);
  if (!isOwner(pid, req.user.id)) return res.status(403).json({ error: 'Shudhu owner member remove korte pare' });
  if (uid === req.user.id) return res.status(400).json({ error: 'Owner nijeke remove korte parbe na' });
  if (!isMember(pid, uid)) return res.status(404).json({ error: 'Ei user project er member noy' });
  db.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?').run(pid, uid);
  db.prepare('UPDATE tasks SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?').run(pid, uid);
  const p = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid);
  // removed user must stop receiving this project's realtime events
  io.to(`user:${uid}`).emit('project:removed', { projectId: pid });
  io.in(`user:${uid}`).socketsLeave(`project:${pid}`);
  notify(uid, `Tomake "${p.name}" project theke remove kora hoyeche`, null, null);
  emitProject(pid, 'members:changed', {}, req.user.id);
  res.json({ ok: true });
});

// ---------- tasks ----------
app.post('/api/projects/:id/tasks', auth, (req, res) => {
  const pid = Number(req.params.id);
  if (!isMember(pid, req.user.id)) return res.status(403).json({ error: 'Access nai' });
  const { title, description, status, priority, due_date, assignee_id } = req.body || {};
  if (!isStr(title) || !title.trim()) return res.status(400).json({ error: 'Task title dorkar' });
  if (description !== undefined && description !== null && !isStr(description))
    return res.status(400).json({ error: 'Description text hote hobe' });
  if (due_date && !isDate(due_date)) return res.status(400).json({ error: 'Due date valid noy (YYYY-MM-DD)' });
  const st = STATUSES.includes(status) ? status : 'todo';
  const pr = PRIORITIES.includes(priority) ? priority : 'medium';
  let assignee = null;
  if (assignee_id) {
    const aid = toId(assignee_id);
    if (!aid || !isMember(pid, aid)) return res.status(400).json({ error: 'Assignee project er member noy' });
    assignee = aid;
  }
  const maxPos = db.prepare('SELECT COALESCE(MAX(position), -1) AS m FROM tasks WHERE project_id = ? AND status = ?').get(pid, st).m;
  const info = db
    .prepare(
      `INSERT INTO tasks (project_id, title, description, status, priority, due_date, assignee_id, created_by, position)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(pid, title.trim(), description || '', st, pr, due_date || null, assignee, req.user.id, maxPos + 1);
  const task = getTask(info.lastInsertRowid);
  if (assignee && assignee !== req.user.id)
    notify(assignee, `${req.user.name} tomake "${task.title}" task assign koreche`, pid, task.id);
  emitProject(pid, 'task:created', { task }, req.user.id);
  res.status(201).json({ task });
});

app.get('/api/tasks/:id', auth, (req, res) => {
  const task = getTask(Number(req.params.id));
  if (!task) return res.status(404).json({ error: 'Task paoa jay nai' });
  if (!isMember(task.project_id, req.user.id)) return res.status(403).json({ error: 'Access nai' });
  const comments = db
    .prepare(
      `SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.task_id = ? ORDER BY c.created_at, c.id`
    )
    .all(task.id);
  res.json({ task, comments });
});

app.put('/api/tasks/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!old) return res.status(404).json({ error: 'Task paoa jay nai' });
  if (!isMember(old.project_id, req.user.id)) return res.status(403).json({ error: 'Access nai' });
  const b = req.body || {};

  if (b.title !== undefined && !isStr(b.title)) return res.status(400).json({ error: 'Title text hote hobe' });
  const title = b.title !== undefined ? b.title.trim() : old.title;
  if (!title) return res.status(400).json({ error: 'Title khali hote pare na' });
  if (b.description !== undefined && b.description !== null && !isStr(b.description))
    return res.status(400).json({ error: 'Description text hote hobe' });
  const description = b.description !== undefined ? b.description || '' : old.description;
  const status = b.status !== undefined ? b.status : old.status;
  const priority = b.priority !== undefined ? b.priority : old.priority;
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Status valid noy' });
  if (!PRIORITIES.includes(priority)) return res.status(400).json({ error: 'Priority valid noy' });
  if (b.due_date && !isDate(b.due_date)) return res.status(400).json({ error: 'Due date valid noy (YYYY-MM-DD)' });
  const due = b.due_date !== undefined ? b.due_date || null : old.due_date;
  let assignee = old.assignee_id;
  if (b.assignee_id !== undefined) {
    if (b.assignee_id === null || b.assignee_id === '') assignee = null;
    else {
      const aid = toId(b.assignee_id);
      if (!aid || !isMember(old.project_id, aid))
        return res.status(400).json({ error: 'Assignee project er member noy' });
      assignee = aid;
    }
  }
  let position = old.position;
  if (b.position !== undefined) {
    position = Number(b.position);
    if (!Number.isInteger(position) || position < 0) return res.status(400).json({ error: 'Position valid noy' });
  } else if (status !== old.status) {
    position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS m FROM tasks WHERE project_id = ? AND status = ?').get(old.project_id, status).m;
  }

  db.prepare(
    `UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=?, assignee_id=?, position=? WHERE id=?`
  ).run(title, description, status, priority, due, assignee, position, id);

  // keep positions tidy inside the destination column when moved with an explicit position
  if (b.position !== undefined) {
    const siblings = db
      .prepare('SELECT id FROM tasks WHERE project_id = ? AND status = ? AND id != ? ORDER BY position, id')
      .all(old.project_id, status, id);
    siblings.splice(Math.min(position, siblings.length), 0, { id });
    const upd = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');
    db.transaction(() => siblings.forEach((s, i) => upd.run(i, s.id)))();
  }

  const task = getTask(id);

  // notifications
  const label = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };
  if (assignee && assignee !== old.assignee_id && assignee !== req.user.id)
    notify(assignee, `${req.user.name} tomake "${task.title}" task assign koreche`, task.project_id, id);
  if (status !== old.status) {
    const targets = new Set([old.created_by, assignee].filter((x) => x && x !== req.user.id));
    targets.forEach((u) =>
      notify(u, `${req.user.name} "${task.title}" ke ${label[status]} e move koreche`, task.project_id, id)
    );
  }

  emitProject(old.project_id, 'task:updated', { task }, req.user.id);
  res.json({ task });
});

app.delete('/api/tasks/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) return res.status(404).json({ error: 'Task paoa jay nai' });
  if (!isMember(task.project_id, req.user.id)) return res.status(403).json({ error: 'Access nai' });
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  emitProject(task.project_id, 'task:deleted', { taskId: id }, req.user.id);
  res.json({ ok: true });
});

// ---------- comments ----------
app.post('/api/tasks/:id/comments', auth, (req, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) return res.status(404).json({ error: 'Task paoa jay nai' });
  if (!isMember(task.project_id, req.user.id)) return res.status(403).json({ error: 'Access nai' });
  const rawBody = (req.body || {}).body;
  const body = isStr(rawBody) ? rawBody.trim() : '';
  if (!body) return res.status(400).json({ error: 'Comment khali hote pare na' });
  const info = db.prepare('INSERT INTO comments (task_id, user_id, body) VALUES (?,?,?)').run(id, req.user.id, body);
  const comment = db
    .prepare('SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?')
    .get(info.lastInsertRowid);
  const targets = new Set([task.created_by, task.assignee_id].filter((x) => x && x !== req.user.id));
  targets.forEach((u) =>
    notify(u, `${req.user.name} "${task.title}" te comment koreche`, task.project_id, id)
  );
  emitProject(task.project_id, 'comment:created', { comment, taskId: id }, req.user.id);
  res.status(201).json({ comment });
});

app.delete('/api/comments/:id', auth, (req, res) => {
  const c = db.prepare('SELECT c.*, t.project_id FROM comments c JOIN tasks t ON t.id = c.task_id WHERE c.id = ?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Comment paoa jay nai' });
  if (c.user_id !== req.user.id && !isOwner(c.project_id, req.user.id))
    return res.status(403).json({ error: 'Shudhu comment er malik ba project owner delete korte pare' });
  db.prepare('DELETE FROM comments WHERE id = ?').run(c.id);
  emitProject(c.project_id, 'comment:deleted', { commentId: c.id, taskId: c.task_id }, req.user.id);
  res.json({ ok: true });
});

// ---------- notifications ----------
app.get('/api/notifications', auth, (req, res) => {
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user.id).c;
  res.json({ notifications, unread });
});

app.post('/api/notifications/read', auth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

// ---------- sockets ----------
io.use((socket, next) => {
  try {
    socket.user = jwt.verify(socket.handshake.auth.token, JWT_SECRET);
    next();
  } catch (e) {
    next(new Error('unauthorized'));
  }
});

io.on('connection', (socket) => {
  socket.join(`user:${socket.user.id}`);
  socket.on('project:join', (projectId, ack) => {
    const pid = Number(projectId);
    if (isMember(pid, socket.user.id)) {
      socket.join(`project:${pid}`);
      if (typeof ack === 'function') ack({ ok: true });
    } else if (typeof ack === 'function') ack({ ok: false });
  });
  socket.on('project:leave', (projectId) => socket.leave(`project:${Number(projectId)}`));
});

// SPA fallback is not needed (hash based), but handle unknown API routes
app.use('/api', (req, res) => res.status(404).json({ error: 'Route paoa jay nai' }));

// JSON error handler (bad JSON body, unexpected exceptions) - never leak HTML/stack traces
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: status === 400 ? 'Request body valid JSON noy' : status >= 500 ? 'Server e somossa hoyeche' : err.message,
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Server cholche: http://localhost:${PORT}`));
}

module.exports = { app, server, io };
