const router = require('express').Router();
const { User, Project, Task, ActivityLog } = require('../models');
const { auth } = require('../middleware/auth');
const { ApiError, asyncH, isDate, isHexColor, toId, paramId, textField, normalizeTags, publicUser, pageParams, pageMeta, pickEnum, escapeRegex } = require('../utils');
const { isMember, isOwner, memberIds, getTask, getProjectTasks, logActivity, deleteProjectCascade } = require('../services');
const rt = require('../realtime');
const { STATUSES, PRIORITIES } = require('../config');

router.use(auth);

const serializeProject = (p, extra = {}) => ({
  id: String(p._id),
  name: p.name,
  description: p.description || '',
  color: p.color || '#6366f1',
  owner_id: String(p.owner_id._id || p.owner_id),
  owner_name: p.owner_id && p.owner_id.name ? p.owner_id.name : undefined,
  created_at: p.created_at,
  ...extra,
});

// ---------- projects ----------
router.get(
  '/',
  asyncH(async (req, res) => {
    const pp = pageParams(req.query, 12);
    const uid = req.user.id;
    const role = pickEnum(req.query.role, ['owned', 'shared'], 'all');
    const q = escapeRegex(req.query.q);

    const filter = { 'members.user_id': uid };
    if (role === 'owned') filter.owner_id = uid;
    if (role === 'shared') filter.owner_id = { $ne: uid };
    if (q) filter.$or = [{ name: { $regex: q, $options: 'i' } }, { description: { $regex: q, $options: 'i' } }];

    const total = await Project.countDocuments(filter);
    const { page, pages, limit, offset } = pageMeta(total, pp.page, pp.limit);
    const projects = await Project.find(filter)
      .populate('owner_id', 'name')
      .sort({ created_at: -1, _id: -1 })
      .skip(offset)
      .limit(limit)
      .lean();

    const pids = projects.map((p) => p._id);
    const taskStats = await Task.aggregate([
      { $match: { project_id: { $in: pids } } },
      {
        $group: {
          _id: '$project_id',
          task_count: { $sum: 1 },
          done_count: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } },
        },
      },
    ]);
    const statsMap = new Map(taskStats.map((s) => [String(s._id), s]));

    const rows = projects.map((p) => {
      const st = statsMap.get(String(p._id)) || { task_count: 0, done_count: 0 };
      return serializeProject(p, {
        task_count: st.task_count,
        done_count: st.done_count,
        member_count: (p.members || []).length,
      });
    });
    res.json({ projects: rows, total, page, pages, limit });
  })
);

// Dashboard KPI gulo (pagination er karone ar sob project client e thake na)
router.get(
  '/summary',
  asyncH(async (req, res) => {
    const uid = req.user.id;
    const mine = await Project.find({ 'members.user_id': uid }).select('owner_id').lean();
    const pids = mine.map((p) => p._id);
    const owned = mine.filter((p) => String(p.owner_id) === String(uid)).length;
    const agg = await Task.aggregate([
      { $match: { project_id: { $in: pids } } },
      { $group: { _id: null, tasks: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } } } },
    ]);
    const open = await Task.countDocuments({ assignee_id: uid, status: { $ne: 'done' } });
    res.json({
      projects: mine.length,
      owned,
      shared: mine.length - owned,
      tasks: agg.length ? agg[0].tasks : 0,
      done: agg.length ? agg[0].done : 0,
      my_open_tasks: open,
    });
  })
);

router.post(
  '/',
  asyncH(async (req, res) => {
    const b = req.body || {};
    const name = textField(b.name, 'Project name', { max: 80, required: true });
    const description = textField(b.description, 'Description', { max: 2000 }) || '';
    const color = b.color && isHexColor(b.color) ? b.color.trim() : '#6366f1';

    const proj = await Project.create({
      name,
      description,
      color,
      owner_id: req.user.id,
      members: [{ user_id: req.user.id, role: 'owner' }],
    });

    await logActivity(proj._id, req.user.id, `created project "${name}"`);
    res.status(201).json({ project: serializeProject(proj) });
  })
);

router.get(
  '/:id',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    const proj = await Project.findById(pid).populate('members.user_id', 'name email').lean();
    if (!proj) throw new ApiError(404, 'Project not found');
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'You do not have access to this project');

    const members = (proj.members || [])
      .filter((m) => m.user_id)
      .map((m) => ({
        id: String(m.user_id._id),
        name: m.user_id.name,
        email: m.user_id.email,
        role: m.role,
      }))
      .sort((a, b) => (b.role === 'owner') - (a.role === 'owner') || a.name.localeCompare(b.name));

    const tasks = await getProjectTasks(pid);
    const rawActivity = await ActivityLog.find({ project_id: pid })
      .populate('user_id', 'name')
      .sort({ created_at: -1 })
      .limit(30)
      .lean();
    const activity = rawActivity.map((a) => ({
      id: String(a._id),
      project_id: String(a.project_id),
      user_id: a.user_id ? String(a.user_id._id) : null,
      user_name: a.user_id && a.user_id.name ? a.user_id.name : 'System',
      action: a.action,
      created_at: a.created_at,
    }));

    res.json({ project: serializeProject(proj), members, tasks, activity });
  })
);

router.put(
  '/:id',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    if (!(await isOwner(pid, req.user.id))) throw new ApiError(403, 'Only the project owner can edit project settings');
    const b = req.body || {};
    const name = textField(b.name, 'Project name', { max: 80 });
    if (name === '') throw new ApiError(400, 'Project name cannot be empty');
    const description = textField(b.description, 'Description', { max: 2000 });
    const p = await Project.findById(pid);
    if (!p) throw new ApiError(404, 'Project not found');

    if (name) p.name = name;
    if (description !== undefined) p.description = description;
    if (b.color !== undefined && isHexColor(b.color)) p.color = b.color.trim();
    await p.save();

    const project = serializeProject(p);
    const act = await logActivity(pid, req.user.id, 'updated project settings');
    rt.emitProject(pid, 'project:updated', { project, activity: act }, req.user.id);
    res.json({ project });
  })
);

router.delete(
  '/:id',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    if (!(await isOwner(pid, req.user.id))) throw new ApiError(403, 'Only the project owner can delete this project');
    const p = await Project.findById(pid).select('name').lean();
    const members = await memberIds(pid);
    await deleteProjectCascade(pid);

    rt.emitProject(pid, 'project:deleted', { projectId: pid }, req.user.id);
    rt.closeProjectRoom(pid);
    await Promise.all(
      members
        .filter((m) => m !== req.user.id)
        .map((m) => rt.notify(m, `Project "${p.name}" was deleted by ${req.user.name}`))
    );
    res.json({ ok: true });
  })
);

// ---------- members ----------
router.post(
  '/:id/members',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    if (!(await isOwner(pid, req.user.id))) throw new ApiError(403, 'Only the project owner can invite members');
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    if (!email) throw new ApiError(400, 'Email address is required');
    const user = await User.findOne({ email, is_active: true });
    if (!user) throw new ApiError(404, 'No active user found with that email address');
    if (await isMember(pid, String(user._id))) throw new ApiError(409, 'User is already a member of this project');

    const proj = await Project.findByIdAndUpdate(
      pid,
      { $push: { members: { user_id: user._id, role: 'member' } } },
      { new: true }
    );
    const act = await logActivity(pid, req.user.id, `added ${user.name} to the project`);
    await rt.notify(String(user._id), `${req.user.name} added you to project "${proj.name}"`, pid, null);
    rt.emitProject(pid, 'members:changed', { activity: act }, req.user.id);
    res.status(201).json({ member: { ...publicUser(user), role: 'member' } });
  })
);

router.delete(
  '/:id/members/:userId',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    const uid = paramId(req.params.userId, 'User');
    if (!(await isOwner(pid, req.user.id))) throw new ApiError(403, 'Only the project owner can remove members');
    if (uid === req.user.id) throw new ApiError(400, 'Project owner cannot remove themselves');
    if (!(await isMember(pid, uid))) throw new ApiError(404, 'User is not a member of this project');

    const [target, proj] = await Promise.all([
      User.findById(uid).select('name').lean(),
      Project.findById(pid).select('name').lean(),
    ]);
    await removeMember(
      pid,
      uid,
      req.user.id,
      `You were removed from project "${proj.name}"`,
      `removed ${target ? target.name : 'a member'} from the project`
    );
    res.json({ ok: true });
  })
);

router.post(
  '/:id/leave',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    if (!(await isMember(pid, req.user.id))) throw new ApiError(404, 'You are not a member of this project');
    if (await isOwner(pid, req.user.id)) throw new ApiError(400, 'Project owner cannot leave; delete the project instead');
    await removeMember(pid, req.user.id, req.user.id, null, 'left the project');
    res.json({ ok: true });
  })
);

async function removeMember(pid, uid, byUserId, message, logText) {
  await Promise.all([
    Project.updateOne({ _id: pid }, { $pull: { members: { user_id: uid } } }),
    Task.updateMany({ project_id: pid, assignee_id: uid }, { $set: { assignee_id: null } }),
  ]);
  const act = logText ? await logActivity(pid, byUserId, logText) : null;
  rt.emitUser(uid, 'project:removed', { projectId: pid });
  rt.leaveProject(uid, pid);
  if (message) await rt.notify(uid, message);
  rt.emitProject(pid, 'members:changed', { activity: act }, byUserId);
}

// ---------- tasks (under project) ----------
router.post(
  '/:id/tasks',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    if (!(await Project.exists({ _id: pid }))) throw new ApiError(404, 'Project not found');
    if (!(await isMember(pid, req.user.id))) throw new ApiError(403, 'Access denied');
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
      if (!assignee || !(await isMember(pid, assignee))) throw new ApiError(400, 'Assignee must be a project member');
    }

    const last = await Task.findOne({ project_id: pid, status }).sort({ position: -1 }).select('position').lean();
    const pos = last ? last.position + 1 : 0;

    const doc = await Task.create({
      project_id: pid,
      title,
      description,
      status,
      priority,
      due_date: b.due_date || null,
      tags,
      assignee_id: assignee,
      created_by: req.user.id,
      position: pos,
    });

    const task = await getTask(doc._id);
    const act = await logActivity(pid, req.user.id, `created task "${task.title}"`);
    if (assignee && assignee !== req.user.id) {
      await rt.notify(assignee, `${req.user.name} assigned you to "${task.title}"`, pid, task.id);
    }
    rt.emitProject(pid, 'task:created', { task, activity: act }, req.user.id);
    res.status(201).json({ task });
  })
);

module.exports = router;
