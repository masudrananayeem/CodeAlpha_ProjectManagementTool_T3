const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { ApiError, isDate, toId, paramId, textField } = require('../utils');
const { isMember, getTask, getComment } = require('../services');
const rt = require('../realtime');
const { STATUSES, PRIORITIES } = require('../config');

router.use(auth);

const LABEL = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };

// ---------- tasks ----------
// Nijer assign kora shob task (shob project theke)
router.get('/mine/list', (req, res) => {
  const tasks = db
    .prepare(
      `SELECT t.*, p.name AS project_name FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.assignee_id = ? ORDER BY (t.status = 'done'), t.due_date IS NULL, t.due_date, t.id DESC`
    )
    .all(req.user.id);
  res.json({ tasks });
});

router.get('/:id', (req, res) => {
  const task = getTask(paramId(req.params.id, 'Task'));
  if (!task) throw new ApiError(404, 'Task paoa jay nai');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access nai');
  const comments = db
    .prepare(
      `SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.task_id = ? ORDER BY c.created_at, c.id`
    )
    .all(task.id);
  res.json({ task, comments });
});

router.put('/:id', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const old = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!old) throw new ApiError(404, 'Task paoa jay nai');
  if (!isMember(old.project_id, req.user.id)) throw new ApiError(403, 'Access nai');
  const b = req.body || {};

  const t = textField(b.title, 'Title', { max: 150 });
  const title = t !== undefined ? t : old.title;
  if (!title) throw new ApiError(400, 'Title khali hote pare na');
  const d = textField(b.description, 'Description', { max: 5000 });
  const description = d !== undefined ? d : old.description;
  const status = b.status !== undefined ? b.status : old.status;
  const priority = b.priority !== undefined ? b.priority : old.priority;
  if (!STATUSES.includes(status)) throw new ApiError(400, 'Status valid noy');
  if (!PRIORITIES.includes(priority)) throw new ApiError(400, 'Priority valid noy');
  if (b.due_date && !isDate(b.due_date)) throw new ApiError(400, 'Due date valid noy (YYYY-MM-DD)');
  const due = b.due_date !== undefined ? b.due_date || null : old.due_date;

  let assignee = old.assignee_id;
  if (b.assignee_id !== undefined) {
    if (b.assignee_id === null || b.assignee_id === '') assignee = null;
    else {
      assignee = toId(b.assignee_id);
      if (!assignee || !isMember(old.project_id, assignee)) throw new ApiError(400, 'Assignee project er member noy');
    }
  }

  let position = old.position;
  if (b.position !== undefined) {
    position = Number(b.position);
    if (!Number.isInteger(position) || position < 0) throw new ApiError(400, 'Position valid noy');
  } else if (status !== old.status) {
    position = db
      .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS m FROM tasks WHERE project_id = ? AND status = ?')
      .get(old.project_id, status).m;
  }

  db.transaction(() => {
    db.prepare(
      'UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=?, assignee_id=?, position=? WHERE id=?'
    ).run(title, description, status, priority, due, assignee, position, id);

    // explicit position diye move korle column er position gulo gochhiye dei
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

  if (assignee && assignee !== old.assignee_id && assignee !== req.user.id)
    rt.notify(assignee, `${req.user.name} tomake "${task.title}" task assign koreche`, task.project_id, id);
  if (status !== old.status) {
    new Set([old.created_by, assignee].filter((x) => x && x !== req.user.id)).forEach((u) =>
      rt.notify(u, `${req.user.name} "${task.title}" ke ${LABEL[status]} e move koreche`, task.project_id, id)
    );
  }

  rt.emitProject(old.project_id, 'task:updated', { task }, req.user.id);
  res.json({ task });
});

router.delete('/:id', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) throw new ApiError(404, 'Task paoa jay nai');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access nai');
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  rt.emitProject(task.project_id, 'task:deleted', { taskId: id }, req.user.id);
  res.json({ ok: true });
});

// ---------- comments ----------
router.post('/:id/comments', (req, res) => {
  const id = paramId(req.params.id, 'Task');
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) throw new ApiError(404, 'Task paoa jay nai');
  if (!isMember(task.project_id, req.user.id)) throw new ApiError(403, 'Access nai');
  const body = textField((req.body || {}).body, 'Comment', { max: 2000 });
  if (!body) throw new ApiError(400, 'Comment khali hote pare na');
  const info = db.prepare('INSERT INTO comments (task_id, user_id, body) VALUES (?,?,?)').run(id, req.user.id, body);
  const comment = getComment(info.lastInsertRowid);
  new Set([task.created_by, task.assignee_id].filter((x) => x && x !== req.user.id)).forEach((u) =>
    rt.notify(u, `${req.user.name} "${task.title}" te comment koreche`, task.project_id, id)
  );
  rt.emitProject(task.project_id, 'comment:created', { comment, taskId: id }, req.user.id);
  res.status(201).json({ comment });
});

module.exports = router;
