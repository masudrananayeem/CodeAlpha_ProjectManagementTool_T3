const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { ApiError, isDate, toId, paramId, textField, normalizeTags } = require('../utils');
const { isMember, getTask, getSubtasks, getComment, logActivity } = require('../services');
const rt = require('../realtime');
const { STATUSES, PRIORITIES } = require('../config');

router.use(auth);

const LABEL = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };

// All tasks assigned to current user across projects
router.get('/mine/list', (req, res) => {
  const tasks = db
    .prepare(
      `SELECT t.*, p.name AS project_name, p.color AS project_color,
        (SELECT COUNT(*) FROM comments WHERE task_id = t.id) AS comment_count,
        (SELECT COUNT(*) FROM subtasks WHERE task_id = t.id) AS subtask_total,
        (SELECT COUNT(*) FROM subtasks WHERE task_id = t.id AND is_done = 1) AS subtask_done
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.assignee_id = ? ORDER BY (t.status = 'done'), t.due_date IS NULL, t.due_date, t.id DESC`
    )
    .all(req.user.id);
  res.json({ tasks });
});

router.get('/:id', (req, res) => {
  const task = getTask(paramId(req.params.id, 'Task'));
  if (!task) throw new ApiError(404, 'Task not found');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access denied');
  const comments = db
    .prepare(
      `SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.task_id = ? ORDER BY c.created_at, c.id`
    )
    .all(task.id);
  const subtasks = getSubtasks(task.id);
  res.json({ task, comments, subtasks });
});

router.put('/:id', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const old = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!old) throw new ApiError(404, 'Task not found');
  if (!isMember(old.project_id, req.user.id)) throw new ApiError(403, 'Access denied');
  const b = req.body || {};

  const t = textField(b.title, 'Title', { max: 150 });
  const title = t !== undefined ? t : old.title;
  if (!title) throw new ApiError(400, 'Title cannot be empty');
  const d = textField(b.description, 'Description', { max: 5000 });
  const description = d !== undefined ? d : old.description;
  const status = b.status !== undefined ? b.status : old.status;
  const priority = b.priority !== undefined ? b.priority : old.priority;
  if (!STATUSES.includes(status)) throw new ApiError(400, 'Invalid status value');
  if (!PRIORITIES.includes(priority)) throw new ApiError(400, 'Invalid priority value');
  if (b.due_date && !isDate(b.due_date)) throw new ApiError(400, 'Due date must be formatted as YYYY-MM-DD');
  const due = b.due_date !== undefined ? b.due_date || null : old.due_date;
  const tags = b.tags !== undefined ? normalizeTags(b.tags) : old.tags;

  let assignee = old.assignee_id;
  if (b.assignee_id !== undefined) {
    if (b.assignee_id === null || b.assignee_id === '') assignee = null;
    else {
      assignee = toId(b.assignee_id);
      if (!assignee || !isMember(old.project_id, assignee)) throw new ApiError(400, 'Assignee must be a project member');
    }
  }

  let position = old.position;
  if (b.position !== undefined) {
    position = Number(b.position);
    if (!Number.isInteger(position) || position < 0) throw new ApiError(400, 'Invalid position value');
  } else if (status !== old.status) {
    position = db
      .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS m FROM tasks WHERE project_id = ? AND status = ?')
      .get(old.project_id, status).m;
  }

  db.transaction(() => {
    db.prepare(
      "UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=?, tags=?, assignee_id=?, position=?, updated_at=datetime('now') WHERE id=?"
    ).run(title, description, status, priority, due, tags, assignee, position, id);

    if (b.position !== undefined) {
      const siblings = db
        .prepare('SELECT id FROM tasks WHERE project_id = ? AND status = ? AND id != ? ORDER BY position, id')
        .all(old.project_id, status, id);
      siblings.splice(Math.min(position, siblings.length), 0, { id });
      const upd = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');
      siblings.forEach((s, i) => upd.run(i, s.id));
    }
  })();

  const task = getTask(id);
  let act = null;

  if (assignee && assignee !== old.assignee_id && assignee !== req.user.id) {
    rt.notify(assignee, `${req.user.name} assigned you to "${task.title}"`, task.project_id, id);
  }
  if (status !== old.status) {
    act = logActivity(old.project_id, req.user.id, `moved "${task.title}" to ${LABEL[status]}`);
    new Set([old.created_by, assignee].filter((x) => x && x !== req.user.id)).forEach((u) =>
      rt.notify(u, `${req.user.name} moved "${task.title}" to ${LABEL[status]}`, task.project_id, id)
    );
  } else if (title !== old.title || assignee !== old.assignee_id || priority !== old.priority) {
    act = logActivity(old.project_id, req.user.id, `updated task "${task.title}"`);
  }

  rt.emitProject(old.project_id, 'task:updated', { task, activity: act }, req.user.id);
  res.json({ task });
});

router.delete('/:id', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) throw new ApiError(404, 'Task not found');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access denied');
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  const act = logActivity(task.project_id, req.user.id, `deleted task "${task.title}"`);
  rt.emitProject(task.project_id, 'task:deleted', { taskId: id, activity: act }, req.user.id);
  res.json({ ok: true });
});

// ---------- subtasks / checklist ----------
router.post('/:id/subtasks', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) throw new ApiError(404, 'Task not found');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access denied');
  const title = textField((req.body || {}).title, 'Checklist item', { max: 200, required: true });
  const maxPos = db.prepare('SELECT COALESCE(MAX(position), -1) AS m FROM subtasks WHERE task_id = ?').get(id).m;
  const info = db.prepare('INSERT INTO subtasks (task_id, title, position) VALUES (?,?,?)').run(id, title, maxPos + 1);
  const subtask = db.prepare('SELECT * FROM subtasks WHERE id = ?').get(info.lastInsertRowid);
  const updatedTask = getTask(id);
  rt.emitProject(task.project_id, 'task:updated', { task: updatedTask }, req.user.id);
  res.status(201).json({ subtask, task: updatedTask });
});

router.patch('/:id/subtasks/:subId', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const subId = paramId(req.params.subId, 'Subtask');
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) throw new ApiError(404, 'Task not found');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access denied');
  const sub = db.prepare('SELECT * FROM subtasks WHERE id = ? AND task_id = ?').get(subId, id);
  if (!sub) throw new ApiError(404, 'Subtask not found');

  const b = req.body || {};
  const title = b.title !== undefined ? textField(b.title, 'Checklist item', { max: 200, required: true }) : sub.title;
  const isDone = b.is_done !== undefined ? (b.is_done ? 1 : 0) : sub.is_done;
  db.prepare('UPDATE subtasks SET title = ?, is_done = ? WHERE id = ?').run(title, isDone, subId);
  const subtask = db.prepare('SELECT * FROM subtasks WHERE id = ?').get(subId);
  const updatedTask = getTask(id);
  rt.emitProject(task.project_id, 'task:updated', { task: updatedTask }, req.user.id);
  res.json({ subtask, task: updatedTask });
});

router.delete('/:id/subtasks/:subId', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const subId = paramId(req.params.subId, 'Subtask');
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) throw new ApiError(404, 'Task not found');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access denied');
  const r = db.prepare('DELETE FROM subtasks WHERE id = ? AND task_id = ?').run(subId, id);
  if (!r.changes) throw new ApiError(404, 'Subtask not found');
  const updatedTask = getTask(id);
  rt.emitProject(task.project_id, 'task:updated', { task: updatedTask }, req.user.id);
  res.json({ ok: true, task: updatedTask });
});

// ---------- comments ----------
router.post('/:id/comments', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) throw new ApiError(404, 'Task not found');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access denied');
  const body = textField((req.body || {}).body, 'Comment', { max: 2000 });
  if (!body) throw new ApiError(400, 'Comment cannot be empty');
  const info = db.prepare('INSERT INTO comments (task_id, user_id, body) VALUES (?,?,?)').run(id, req.user.id, body);
  const comment = getComment(info.lastInsertRowid);
  new Set([task.created_by, task.assignee_id].filter((x) => x && x !== req.user.id)).forEach((u) =>
    rt.notify(u, `${req.user.name} commented on "${task.title}"`, task.project_id, id)
  );
  rt.emitProject(task.project_id, 'comment:created', { comment, taskId: id }, req.user.id);
  res.status(201).json({ comment });
});

module.exports = router;
