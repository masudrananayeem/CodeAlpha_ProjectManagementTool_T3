const router = require('express').Router();
const { Task, Comment } = require('../models');
const { auth } = require('../middleware/auth');
const { ApiError, asyncH, isDate, toId, paramId, textField, normalizeTags, pageParams, pageMeta, pickEnum, escapeRegex } = require('../utils');
const mongoose = require('mongoose');
const { isMember, serializeTask, getTask, serializeSubtasks, getComment, logActivity } = require('../services');
const rt = require('../realtime');
const { STATUSES, PRIORITIES } = require('../config');

router.use(auth);

const LABEL = { todo: 'To Do', inprogress: 'In Progress', review: 'Review', done: 'Done' };

// Navbar er "open tasks" pill er jonno halka count (puro list ar ante hoy na)
router.get(
  '/mine/count',
  asyncH(async (req, res) => {
    const open = await Task.countDocuments({ assignee_id: req.user.id, status: { $ne: 'done' } });
    res.json({ open });
  })
);

// ?page=&limit=&status=open|todo|inprogress|review|done|all &priority= &q=
router.get(
  '/mine/list',
  asyncH(async (req, res) => {
    const pp = pageParams(req.query, 15);
    const uid = new mongoose.Types.ObjectId(req.user.id);
    const filter = { assignee_id: uid };

    const status = pickEnum(req.query.status, ['open', ...STATUSES], 'all');
    if (status === 'open') filter.status = { $ne: 'done' };
    else if (status !== 'all') filter.status = status;
    const priority = pickEnum(req.query.priority, PRIORITIES);
    if (priority) filter.priority = priority;
    const q = escapeRegex(req.query.q);
    if (q) filter.title = { $regex: q, $options: 'i' };

    const total = await Task.countDocuments(filter);
    const { page, pages, limit, offset } = pageMeta(total, pp.page, pp.limit);

    // order: open first, then has-due-date (earliest first), then newest
    const rows = await Task.aggregate([
      { $match: filter },
      {
        $addFields: {
          _done: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] },
          _noDue: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$due_date', ''] } }, 0] }, 0, 1] },
          _due: { $ifNull: ['$due_date', ''] },
        },
      },
      { $sort: { _done: 1, _noDue: 1, _due: 1, created_at: -1, _id: -1 } },
      { $skip: offset },
      { $limit: limit },
      { $project: { _done: 0, _noDue: 0, _due: 0 } },
    ]);
    const tasks = await Task.populate(rows, [
      { path: 'project_id', select: 'name color' },
      { path: 'assignee_id', select: 'name' },
      { path: 'created_by', select: 'name' },
    ]);

    const ids = tasks.map((t) => t._id);
    const counts = await Comment.aggregate([
      { $match: { task_id: { $in: ids } } },
      { $group: { _id: '$task_id', c: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((x) => [String(x._id), x.c]));

    const list = tasks.filter((t) => t.project_id).map((t) => serializeTask(t, countMap.get(String(t._id)) || 0));
    res.json({ tasks: list, total, page, pages, limit });
  })
);

router.get(
  '/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const raw = await Task.findById(id).lean();
    if (!raw) throw new ApiError(404, 'Task not found');
    const pid = String(raw.project_id);
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');

    const [task, rawComments] = await Promise.all([
      getTask(id),
      Comment.find({ task_id: id }).populate('user_id', 'name').sort({ created_at: 1 }).lean(),
    ]);
    const comments = rawComments.map((c) => ({
      id: String(c._id),
      task_id: String(c.task_id),
      user_id: c.user_id ? String(c.user_id._id || c.user_id) : null,
      user_name: c.user_id && c.user_id.name ? c.user_id.name : 'Deleted user',
      body: c.body,
      created_at: c.created_at,
    }));
    res.json({ task, comments, subtasks: serializeSubtasks(raw) });
  })
);

router.put(
  '/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const old = await Task.findById(id);
    if (!old) throw new ApiError(404, 'Task not found');
    const pid = String(old.project_id);
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');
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

    const oldAssignee = old.assignee_id ? String(old.assignee_id) : null;
    const oldStatus = old.status;
    const oldTitle = old.title;
    const oldPriority = old.priority;
    const oldCreator = old.created_by ? String(old.created_by) : null;

    let assignee = oldAssignee;
    if (b.assignee_id !== undefined) {
      if (b.assignee_id === null || b.assignee_id === '') assignee = null;
      else {
        assignee = toId(b.assignee_id);
        if (!assignee || !(await isMember(pid, assignee))) throw new ApiError(400, 'Assignee must be a project member');
      }
    }

    let position = old.position;
    if (b.position !== undefined) {
      position = Number(b.position);
      if (!Number.isInteger(position) || position < 0) throw new ApiError(400, 'Invalid position value');
    } else if (status !== oldStatus) {
      const last = await Task.findOne({ project_id: pid, status }).sort({ position: -1 }).select('position').lean();
      position = last ? last.position + 1 : 0;
    }

    old.title = title;
    old.description = description;
    old.status = status;
    old.priority = priority;
    old.due_date = due;
    old.tags = tags;
    old.assignee_id = assignee;
    old.position = position;
    await old.save();

    if (b.position !== undefined) {
      const siblings = await Task.find({ project_id: pid, status, _id: { $ne: id } })
        .sort({ position: 1, created_at: 1 })
        .select('_id')
        .lean();
      siblings.splice(Math.min(position, siblings.length), 0, { _id: old._id });
      const ops = siblings.map((s, idx) => ({
        updateOne: { filter: { _id: s._id }, update: { $set: { position: idx } } },
      }));
      if (ops.length) await Task.bulkWrite(ops);
    }

    const task = await getTask(id);
    let act = null;

    if (assignee && assignee !== oldAssignee && assignee !== req.user.id) {
      await rt.notify(assignee, `${req.user.name} assigned you to "${task.title}"`, pid, id);
    }
    if (status !== oldStatus) {
      act = await logActivity(pid, req.user.id, `moved "${task.title}" to ${LABEL[status]}`);
      const targets = [...new Set([oldCreator, assignee].filter((x) => x && x !== req.user.id))];
      await Promise.all(targets.map((u) => rt.notify(u, `${req.user.name} moved "${task.title}" to ${LABEL[status]}`, pid, id)));
    } else if (title !== oldTitle || assignee !== oldAssignee || priority !== oldPriority) {
      act = await logActivity(pid, req.user.id, `updated task "${task.title}"`);
    }

    rt.emitProject(pid, 'task:updated', { task, activity: act }, req.user.id);
    res.json({ task });
  })
);

router.delete(
  '/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const task = await Task.findById(id).lean();
    if (!task) throw new ApiError(404, 'Task not found');
    const pid = String(task.project_id);
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');

    await Promise.all([Task.deleteOne({ _id: id }), Comment.deleteMany({ task_id: id })]);
    const act = await logActivity(pid, req.user.id, `deleted task "${task.title}"`);
    rt.emitProject(pid, 'task:deleted', { taskId: id, activity: act }, req.user.id);
    res.json({ ok: true });
  })
);

// ---------- subtasks / checklist ----------
router.post(
  '/:id/subtasks',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const taskDoc = await Task.findById(id);
    if (!taskDoc) throw new ApiError(404, 'Task not found');
    const pid = String(taskDoc.project_id);
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');

    const title = textField((req.body || {}).title, 'Checklist item', { max: 200, required: true });
    const maxPos = taskDoc.subtasks.reduce((m, s) => Math.max(m, s.position || 0), -1);
    taskDoc.subtasks.push({ title, is_done: false, position: maxPos + 1 });
    await taskDoc.save();

    const created = taskDoc.subtasks[taskDoc.subtasks.length - 1];
    const subtask = {
      id: String(created._id),
      task_id: id,
      title: created.title,
      is_done: created.is_done ? 1 : 0,
      position: created.position,
      created_at: created.created_at,
    };
    const updatedTask = await getTask(id);
    rt.emitProject(pid, 'task:updated', { task: updatedTask }, req.user.id);
    res.status(201).json({ subtask, task: updatedTask });
  })
);

router.patch(
  '/:id/subtasks/:subId',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const subId = paramId(req.params.subId, 'Subtask');
    const taskDoc = await Task.findById(id);
    if (!taskDoc) throw new ApiError(404, 'Task not found');
    const pid = String(taskDoc.project_id);
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');

    const sub = taskDoc.subtasks.id(subId);
    if (!sub) throw new ApiError(404, 'Subtask not found');

    const b = req.body || {};
    if (b.title !== undefined) sub.title = textField(b.title, 'Checklist item', { max: 200, required: true });
    if (b.is_done !== undefined) sub.is_done = !!b.is_done;
    await taskDoc.save();

    const subtask = {
      id: String(sub._id),
      task_id: id,
      title: sub.title,
      is_done: sub.is_done ? 1 : 0,
      position: sub.position,
      created_at: sub.created_at,
    };
    const updatedTask = await getTask(id);
    rt.emitProject(pid, 'task:updated', { task: updatedTask }, req.user.id);
    res.json({ subtask, task: updatedTask });
  })
);

router.delete(
  '/:id/subtasks/:subId',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const subId = paramId(req.params.subId, 'Subtask');
    const taskDoc = await Task.findById(id);
    if (!taskDoc) throw new ApiError(404, 'Task not found');
    const pid = String(taskDoc.project_id);
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');

    const sub = taskDoc.subtasks.id(subId);
    if (!sub) throw new ApiError(404, 'Subtask not found');
    sub.deleteOne();
    await taskDoc.save();

    const updatedTask = await getTask(id);
    rt.emitProject(pid, 'task:updated', { task: updatedTask }, req.user.id);
    res.json({ ok: true, task: updatedTask });
  })
);

// ---------- comments ----------
router.post(
  '/:id/comments',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const task = await Task.findById(id).lean();
    if (!task) throw new ApiError(404, 'Task not found');
    const pid = String(task.project_id);
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');

    const body = textField((req.body || {}).body, 'Comment', { max: 2000 });
    if (!body) throw new ApiError(400, 'Comment cannot be empty');

    const doc = await Comment.create({ task_id: id, project_id: pid, user_id: req.user.id, body });
    const comment = await getComment(doc._id);
    const targets = [...new Set([task.created_by ? String(task.created_by) : null, task.assignee_id ? String(task.assignee_id) : null].filter((x) => x && x !== req.user.id))];
    await Promise.all(targets.map((u) => rt.notify(u, `${req.user.name} commented on "${task.title}"`, pid, id)));
    rt.emitProject(pid, 'comment:created', { comment, taskId: id }, req.user.id);
    res.status(201).json({ comment });
  })
);

module.exports = router;
