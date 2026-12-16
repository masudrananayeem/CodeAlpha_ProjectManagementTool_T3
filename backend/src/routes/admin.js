const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { User, Project, Task, Comment, Notification } = require('../models');
const { auth, adminOnly } = require('../middleware/auth');
const { ApiError, asyncH, isStr, paramId, textField, pageParams, pageMeta, pickEnum, escapeRegex, publicUser } = require('../utils');
const { memberIds, deleteProjectCascade } = require('../services');
const rt = require('../realtime');
const { ROLES } = require('../config');

router.use(auth, adminOnly);

// ---------- dashboard ----------
router.get(
  '/stats',
  asyncH(async (req, res) => {
    const [
      users,
      activeUsers,
      admins,
      projects,
      tasks,
      comments,
      statusAgg,
      prioAgg,
      recentUsersDocs,
      recentProjectsDocs,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ is_active: true }),
      User.countDocuments({ role: 'admin' }),
      Project.countDocuments(),
      Task.countDocuments(),
      Comment.countDocuments(),
      Task.aggregate([{ $group: { _id: '$status', c: { $sum: 1 } } }]),
      Task.aggregate([{ $group: { _id: '$priority', c: { $sum: 1 } } }]),
      User.find().sort({ created_at: -1 }).limit(5).select('name email role is_active created_at').lean(),
      Project.find().sort({ created_at: -1 }).limit(5).populate('owner_id', 'name').lean(),
    ]);

    const byStatus = Object.fromEntries(statusAgg.map((r) => [r._id, r.c]));
    const byPriority = Object.fromEntries(prioAgg.map((r) => [r._id, r.c]));

    res.json({
      totals: { users, activeUsers, admins, projects, tasks, comments },
      tasksByStatus: { todo: 0, inprogress: 0, review: 0, done: 0, ...byStatus },
      tasksByPriority: { low: 0, medium: 0, high: 0, ...byPriority },
      recentUsers: recentUsersDocs.map(publicUser),
      recentProjects: recentProjectsDocs.map((p) => ({
        id: String(p._id),
        name: p.name,
        color: p.color || '#6366f1',
        created_at: p.created_at,
        owner_name: p.owner_id && p.owner_id.name ? p.owner_id.name : 'Unknown',
      })),
    });
  })
);

// ---------- users ----------
router.get(
  '/users',
  asyncH(async (req, res) => {
    const pp = pageParams(req.query);
    const q = escapeRegex(req.query.q);
    const filter = {};
    if (q) filter.$or = [{ name: { $regex: q, $options: 'i' } }, { email: { $regex: q, $options: 'i' } }];
    const role = pickEnum(req.query.role, ROLES);
    if (role) filter.role = role;
    const status = pickEnum(req.query.status, ['active', 'suspended']);
    if (status) filter.is_active = status === 'active';

    const total = await User.countDocuments(filter);
    const { page, pages, limit, offset } = pageMeta(total, pp.page, pp.limit);
    const docs = await User.find(filter)
      .sort({ created_at: -1, _id: -1 })
      .skip(offset)
      .limit(limit)
      .select('name email role is_active created_at')
      .lean();

    const uids = docs.map((u) => u._id);
    const [projCounts, taskCounts] = await Promise.all([
      Project.aggregate([
        { $unwind: '$members' },
        { $match: { 'members.user_id': { $in: uids } } },
        { $group: { _id: '$members.user_id', c: { $sum: 1 } } },
      ]),
      Task.aggregate([
        { $match: { assignee_id: { $in: uids } } },
        { $group: { _id: '$assignee_id', c: { $sum: 1 } } },
      ]),
    ]);
    const pMap = new Map(projCounts.map((x) => [String(x._id), x.c]));
    const tMap = new Map(taskCounts.map((x) => [String(x._id), x.c]));

    const users = docs.map((u) => ({
      ...publicUser(u),
      project_count: pMap.get(String(u._id)) || 0,
      task_count: tMap.get(String(u._id)) || 0,
    }));

    res.json({ users, total, page, pages, limit });
  })
);

router.patch(
  '/users/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'User');
    const user = await User.findById(id);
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
    if (b.is_active !== undefined) active = !!b.is_active;
    if (id === req.user.id && (role !== user.role || active !== user.is_active)) {
      throw new ApiError(400, 'You cannot change your own role or active status');
    }

    if (name) user.name = name;
    user.role = role;
    user.is_active = active;
    await user.save();
    if (!active) rt.disconnectUser(id);
    res.json({ user: publicUser(user) });
  })
);

router.post(
  '/users/:id/reset-password',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'User');
    const pw = (req.body || {}).new_password;
    if (!isStr(pw) || pw.length < 6 || pw.length > 100) throw new ApiError(400, 'Password must be between 6 and 100 characters');
    const user = await User.findByIdAndUpdate(id, { password_hash: bcrypt.hashSync(pw, 10) });
    if (!user) throw new ApiError(404, 'User not found');
    res.json({ ok: true });
  })
);

router.delete(
  '/users/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'User');
    if (id === req.user.id) throw new ApiError(400, 'You cannot delete your own account');
    if (!(await User.exists({ _id: id }))) throw new ApiError(404, 'User not found');

    const owned = await Project.find({ owner_id: id }).select('name members.user_id').lean();
    for (const p of owned) {
      const pid = String(p._id);
      const members = (p.members || []).map((m) => String(m.user_id)).filter((m) => m !== id);
      await deleteProjectCascade(pid);
      rt.emitProject(pid, 'project:deleted', { projectId: pid }, req.user.id);
      rt.closeProjectRoom(pid);
      await Promise.all(members.map((m) => rt.notify(m, `Project "${p.name}" was deleted`)));
    }

    await Promise.all([
      Project.updateMany({ 'members.user_id': id }, { $pull: { members: { user_id: id } } }),
      Task.updateMany({ assignee_id: id }, { $set: { assignee_id: null } }),
      Notification.deleteMany({ user_id: id }),
      User.deleteOne({ _id: id }),
    ]);
    rt.disconnectUser(id);
    res.json({ ok: true });
  })
);

// ---------- projects ----------
router.get(
  '/projects',
  asyncH(async (req, res) => {
    const pp = pageParams(req.query);
    const q = escapeRegex(req.query.q);
    const filter = q ? { name: { $regex: q, $options: 'i' } } : {};

    const total = await Project.countDocuments(filter);
    const { page, pages, limit, offset } = pageMeta(total, pp.page, pp.limit);
    const docs = await Project.find(filter)
      .populate('owner_id', 'name email')
      .sort({ created_at: -1, _id: -1 })
      .skip(offset)
      .limit(limit)
      .lean();

    const pids = docs.map((p) => p._id);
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

    const projects = docs.map((p) => {
      const st = statsMap.get(String(p._id)) || { task_count: 0, done_count: 0 };
      return {
        id: String(p._id),
        name: p.name,
        description: p.description || '',
        color: p.color || '#6366f1',
        owner_name: p.owner_id && p.owner_id.name ? p.owner_id.name : 'Unknown',
        owner_email: p.owner_id && p.owner_id.email ? p.owner_id.email : '',
        task_count: st.task_count,
        done_count: st.done_count,
        member_count: (p.members || []).length,
        created_at: p.created_at,
      };
    });

    res.json({ projects, total, page, pages, limit });
  })
);

router.get(
  '/projects/:id',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    const proj = await Project.findById(pid)
      .populate('owner_id', 'name')
      .populate('members.user_id', 'name email')
      .lean();
    if (!proj) throw new ApiError(404, 'Project not found');

    const members = (proj.members || [])
      .filter((m) => m.user_id)
      .map((m) => ({
        id: String(m.user_id._id),
        name: m.user_id.name,
        email: m.user_id.email,
        role: m.role,
      }));

    const pp = pageParams(req.query, 10);
    const taskFilter = { project_id: pid };
    const taskTotal = await Task.countDocuments(taskFilter);
    const tm = pageMeta(taskTotal, pp.page, pp.limit);
    const doneTotal = await Task.countDocuments({ project_id: pid, status: 'done' });
    const taskDocs = await Task.find(taskFilter)
      .populate('assignee_id', 'name')
      .sort({ created_at: -1, _id: -1 })
      .skip(tm.offset)
      .limit(tm.limit)
      .lean();
    const tids = taskDocs.map((t) => t._id);
    const counts = await Comment.aggregate([
      { $match: { task_id: { $in: tids } } },
      { $group: { _id: '$task_id', c: { $sum: 1 } } },
    ]);
    const cMap = new Map(counts.map((x) => [String(x._id), x.c]));

    const tasks = taskDocs.map((t) => ({
      id: String(t._id),
      title: t.title,
      status: t.status,
      priority: t.priority,
      due_date: t.due_date,
      assignee_name: t.assignee_id && t.assignee_id.name ? t.assignee_id.name : null,
      comment_count: cMap.get(String(t._id)) || 0,
    }));

    res.json({
      project: {
        id: String(proj._id),
        name: proj.name,
        description: proj.description || '',
        color: proj.color || '#6366f1',
        owner_name: proj.owner_id && proj.owner_id.name ? proj.owner_id.name : 'Unknown',
        created_at: proj.created_at,
      },
      members,
      tasks,
      task_total: taskTotal,
      task_done: doneTotal,
      page: tm.page,
      pages: tm.pages,
      limit: tm.limit,
    });
  })
);

router.delete(
  '/projects/:id',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    const p = await Project.findById(pid).select('name').lean();
    if (!p) throw new ApiError(404, 'Project not found');
    const members = await memberIds(pid);
    await deleteProjectCascade(pid);
    rt.emitProject(pid, 'project:deleted', { projectId: pid }, req.user.id);
    rt.closeProjectRoom(pid);
    await Promise.all(members.map((m) => rt.notify(m, `Administrator deleted project "${p.name}"`)));
    res.json({ ok: true });
  })
);

module.exports = router;
