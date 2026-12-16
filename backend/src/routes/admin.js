const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { User, Project, Task, Comment, Notification, AuditLog } = require('../models');
const { auth, adminOnly } = require('../middleware/auth');
const { ApiError, asyncH, isStr, paramId, textField, pageParams, pageMeta, pickEnum, escapeRegex, publicUser } = require('../utils');
const { memberIds, deleteProjectCascade, audit, getTask, getComment, logActivity } = require('../services');
const { STATUSES, PRIORITIES } = require('../config');
const { isHexColor, toId } = require('../utils');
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

    let email = user.email;
    if (b.email !== undefined) {
      email = String(b.email || '').trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 120) throw new ApiError(400, 'Please enter a valid email address');
      if (email !== user.email && (await User.exists({ email, _id: { $ne: id } }))) throw new ApiError(409, 'Another account already uses this email');
    }

    const changes = [];
    if (name && name !== user.name) changes.push('name');
    if (email !== user.email) changes.push('email');
    if (role !== user.role) changes.push(`role -> ${role}`);
    if (active !== user.is_active) changes.push(active ? 'activated' : 'suspended');
    if (name) user.name = name;
    user.email = email;
    user.role = role;
    user.is_active = active;
    await user.save();
    if (!active) rt.disconnectUser(id);
    if (changes.length) await audit(req.user, `updated user (${changes.join(', ')})`, 'user', user.email);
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
    await audit(req.user, 'reset user password', 'user', user.email);
    res.json({ ok: true });
  })
);

router.delete(
  '/users/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'User');
    if (id === req.user.id) throw new ApiError(400, 'You cannot delete your own account');
    const victim = await User.findById(id).select('email').lean();
    if (!victim) throw new ApiError(404, 'User not found');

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
    await audit(req.user, 'deleted user', 'user', victim.email);
    res.json({ ok: true });
  })
);

// admin notun user toiri kore
router.post(
  '/users',
  asyncH(async (req, res) => {
    const b = req.body || {};
    const name = textField(b.name, 'Name', { max: 80, required: true });
    const email = String(b.email || '').trim().toLowerCase();
    const pw = b.password;
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 120) throw new ApiError(400, 'Please enter a valid email address');
    if (!isStr(pw) || pw.length < 6 || pw.length > 100) throw new ApiError(400, 'Password must be between 6 and 100 characters');
    const role = b.role === undefined ? 'user' : b.role;
    if (!ROLES.includes(role)) throw new ApiError(400, 'Invalid role');
    if (await User.exists({ email })) throw new ApiError(409, 'An account with this email already exists');
    const user = await User.create({ name, email, role, password_hash: bcrypt.hashSync(pw, 10) });
    await audit(req.user, `created ${role} account`, 'user', email);
    res.status(201).json({ user: publicUser(user) });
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
    await audit(req.user, 'deleted project', 'project', p.name);
    res.json({ ok: true });
  })
);

// admin project er name/description/color/owner bodlate pare
router.patch(
  '/projects/:id',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    const b = req.body || {};
    const proj = await Project.findById(pid);
    if (!proj) throw new ApiError(404, 'Project not found');

    const name = textField(b.name, 'Project name', { max: 80 });
    if (name === '') throw new ApiError(400, 'Project name cannot be empty');
    const description = textField(b.description, 'Description', { max: 2000 });
    const changes = [];
    if (name && name !== proj.name) { proj.name = name; changes.push('name'); }
    if (description !== undefined && description !== proj.description) { proj.description = description; changes.push('description'); }
    if (b.color !== undefined) {
      if (!isHexColor(b.color)) throw new ApiError(400, 'Color must be a hex value like #6366f1');
      proj.color = b.color.trim(); changes.push('color');
    }
    let newOwnerName = null;
    if (b.owner_id !== undefined && String(b.owner_id) !== String(proj.owner_id)) {
      const oid = toId(b.owner_id);
      const owner = oid ? await User.findOne({ _id: oid, is_active: true }).select('name').lean() : null;
      if (!owner) throw new ApiError(400, 'New owner must be an active user');
      proj.members.forEach((m) => { if (String(m.user_id) === String(proj.owner_id)) m.role = 'member'; });
      const existing = proj.members.find((m) => String(m.user_id) === oid);
      if (existing) existing.role = 'owner'; else proj.members.push({ user_id: oid, role: 'owner' });
      proj.owner_id = oid;
      newOwnerName = owner.name;
      changes.push(`owner -> ${owner.name}`);
    }
    await proj.save();
    if (changes.length) {
      await audit(req.user, `edited project (${changes.join(', ')})`, 'project', proj.name);
      const act = await logActivity(pid, req.user.id, 'project was updated by an administrator');
      rt.emitProject(pid, 'project:updated', {
        project: { id: pid, name: proj.name, description: proj.description, color: proj.color, owner_id: String(proj.owner_id) },
        activity: act,
      }, req.user.id);
      if (newOwnerName) await rt.notify(String(proj.owner_id), `You are now the owner of project "${proj.name}"`, pid, null);
    }
    res.json({ ok: true });
  })
);

router.post(
  '/projects/:id/members',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    if (!email) throw new ApiError(400, 'Email address is required');
    const proj = await Project.findById(pid);
    if (!proj) throw new ApiError(404, 'Project not found');
    const user = await User.findOne({ email, is_active: true });
    if (!user) throw new ApiError(404, 'No active user found with that email address');
    if (proj.members.some((m) => String(m.user_id) === String(user._id))) throw new ApiError(409, 'User is already a member of this project');
    proj.members.push({ user_id: user._id, role: 'member' });
    await proj.save();
    const act = await logActivity(pid, req.user.id, `administrator added ${user.name} to the project`);
    await rt.notify(String(user._id), `An administrator added you to project "${proj.name}"`, pid, null);
    rt.emitProject(pid, 'members:changed', { activity: act }, req.user.id);
    await audit(req.user, 'added member to project', 'project', `${proj.name} <- ${user.email}`);
    res.status(201).json({ member: { id: String(user._id), name: user.name, email: user.email, role: 'member' } });
  })
);

router.delete(
  '/projects/:id/members/:userId',
  asyncH(async (req, res) => {
    const pid = paramId(req.params.id, 'Project');
    const uid = paramId(req.params.userId, 'User');
    const proj = await Project.findById(pid);
    if (!proj) throw new ApiError(404, 'Project not found');
    if (String(proj.owner_id) === uid) throw new ApiError(400, 'Cannot remove the project owner. Transfer ownership first.');
    if (!proj.members.some((m) => String(m.user_id) === uid)) throw new ApiError(404, 'User is not a member of this project');
    const target = await User.findById(uid).select('name email').lean();
    await Promise.all([
      Project.updateOne({ _id: pid }, { $pull: { members: { user_id: uid } } }),
      Task.updateMany({ project_id: pid, assignee_id: uid }, { $set: { assignee_id: null } }),
    ]);
    const act = await logActivity(pid, req.user.id, `administrator removed ${target ? target.name : 'a member'} from the project`);
    rt.emitUser(uid, 'project:removed', { projectId: pid });
    rt.leaveProject(uid, pid);
    await rt.notify(uid, `An administrator removed you from project "${proj.name}"`);
    rt.emitProject(pid, 'members:changed', { activity: act }, req.user.id);
    await audit(req.user, 'removed member from project', 'project', `${proj.name} -> ${target ? target.email : uid}`);
    res.json({ ok: true });
  })
);

// ---------- task / comment moderation ----------
router.get(
  '/tasks/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const task = await getTask(id);
    if (!task) throw new ApiError(404, 'Task not found');
    const docs = await Comment.find({ task_id: id }).populate('user_id', 'name').sort({ created_at: 1 }).limit(200).lean();
    const comments = docs.map((c) => ({
      id: String(c._id),
      user_name: c.user_id && c.user_id.name ? c.user_id.name : 'Deleted user',
      body: c.body,
      created_at: c.created_at,
    }));
    res.json({ task, comments });
  })
);

router.patch(
  '/tasks/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const b = req.body || {};
    const task = await Task.findById(id);
    if (!task) throw new ApiError(404, 'Task not found');
    const changes = [];
    if (b.status !== undefined) {
      if (!STATUSES.includes(b.status)) throw new ApiError(400, 'Invalid status value');
      if (b.status !== task.status) {
        const last = await Task.findOne({ project_id: task.project_id, status: b.status }).sort({ position: -1 }).select('position').lean();
        task.position = last ? last.position + 1 : 0;
        task.status = b.status; changes.push(`status -> ${b.status}`);
      }
    }
    if (b.priority !== undefined) {
      if (!PRIORITIES.includes(b.priority)) throw new ApiError(400, 'Invalid priority value');
      if (b.priority !== task.priority) { task.priority = b.priority; changes.push(`priority -> ${b.priority}`); }
    }
    await task.save();
    if (changes.length) {
      const pid = String(task.project_id);
      const act = await logActivity(pid, req.user.id, `administrator changed "${task.title}" (${changes.join(', ')})`);
      rt.emitProject(pid, 'task:updated', { task: await getTask(id), activity: act }, req.user.id);
      await audit(req.user, `edited task (${changes.join(', ')})`, 'task', task.title);
    }
    res.json({ task: await getTask(id) });
  })
);

router.delete(
  '/tasks/:id',
  asyncH(async (req, res) => {
    const id = paramId(req.params.id, 'Task');
    const task = await Task.findById(id).lean();
    if (!task) throw new ApiError(404, 'Task not found');
    const pid = String(task.project_id);
    await Promise.all([Comment.deleteMany({ task_id: id }), Task.deleteOne({ _id: id })]);
    const act = await logActivity(pid, req.user.id, `administrator deleted task "${task.title}"`);
    rt.emitProject(pid, 'task:deleted', { taskId: id, activity: act }, req.user.id);
    await audit(req.user, 'deleted task', 'task', task.title);
    res.json({ ok: true });
  })
);

router.delete(
  '/comments/:id',
  asyncH(async (req, res) => {
    const cid = paramId(req.params.id, 'Comment');
    const c = await Comment.findById(cid).lean();
    if (!c) throw new ApiError(404, 'Comment not found');
    await Comment.deleteOne({ _id: cid });
    rt.emitProject(String(c.project_id), 'comment:deleted', { commentId: cid, taskId: String(c.task_id) }, req.user.id);
    await audit(req.user, 'deleted comment', 'comment', String(c.body).slice(0, 60));
    res.json({ ok: true });
  })
);

// ---------- broadcast (announcement) ----------
router.post(
  '/broadcast',
  asyncH(async (req, res) => {
    const message = textField((req.body || {}).message, 'Message', { max: 300, required: true });
    const audience = pickEnum((req.body || {}).audience, ['all', 'admins'], 'all');
    const filter = { is_active: true };
    if (audience === 'admins') filter.role = 'admin';
    const users = await User.find(filter).select('_id').lean();
    const text = `Announcement: ${message}`;
    const BATCH = 500;
    for (let i = 0; i < users.length; i += BATCH) {
      const chunk = users.slice(i, i + BATCH);
      const docs = await Notification.insertMany(chunk.map((u) => ({ user_id: u._id, message: text })));
      docs.forEach((d) => rt.emitUser(String(d.user_id), 'notification', {
        id: String(d._id), user_id: String(d.user_id), message: d.message, project_id: null, task_id: null, is_read: 0, created_at: d.created_at,
      }));
    }
    await audit(req.user, `sent announcement to ${audience} (${users.length} users)`, 'broadcast', message);
    res.status(201).json({ sent: users.length });
  })
);

// ---------- audit log ----------
router.get(
  '/audit',
  asyncH(async (req, res) => {
    const pp = pageParams(req.query, 20);
    const q = escapeRegex(req.query.q);
    const filter = q ? { $or: [{ action: { $regex: q, $options: 'i' } }, { target_label: { $regex: q, $options: 'i' } }, { admin_name: { $regex: q, $options: 'i' } }] } : {};
    const total = await AuditLog.countDocuments(filter);
    const { page, pages, limit, offset } = pageMeta(total, pp.page, pp.limit);
    const docs = await AuditLog.find(filter).sort({ created_at: -1, _id: -1 }).skip(offset).limit(limit).lean();
    const logs = docs.map((l) => ({
      id: String(l._id), admin_name: l.admin_name, action: l.action, target_type: l.target_type, target_label: l.target_label, created_at: l.created_at,
    }));
    res.json({ logs, total, page, pages, limit });
  })
);

module.exports = router;
