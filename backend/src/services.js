const { Project, Task, Comment, ActivityLog, AuditLog } = require('./models');

async function isMember(projectId, userId) {
  return !!(await Project.exists({ _id: projectId, 'members.user_id': userId }));
}

async function isOwner(projectId, userId) {
  return !!(await Project.exists({ _id: projectId, owner_id: userId }));
}

async function memberIds(projectId) {
  const p = await Project.findById(projectId).select('members.user_id').lean();
  return p ? p.members.map((m) => String(m.user_id)) : [];
}

function serializeTask(t, commentCount = 0) {
  const subtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
  return {
    id: String(t._id),
    project_id: String((t.project_id && t.project_id._id) || t.project_id),
    project_name: t.project_id && t.project_id.name ? t.project_id.name : undefined,
    project_color: t.project_id && t.project_id.color ? t.project_id.color : undefined,
    title: t.title,
    description: t.description || '',
    status: t.status,
    priority: t.priority,
    due_date: t.due_date || null,
    tags: t.tags || '',
    assignee_id: t.assignee_id ? String(t.assignee_id._id || t.assignee_id) : null,
    assignee_name: t.assignee_id && t.assignee_id.name ? t.assignee_id.name : null,
    created_by: t.created_by ? String(t.created_by._id || t.created_by) : null,
    creator_name: t.created_by && t.created_by.name ? t.created_by.name : 'Deleted user',
    position: t.position || 0,
    comment_count: commentCount,
    subtask_total: subtasks.length,
    subtask_done: subtasks.filter((s) => s.is_done).length,
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

async function getTask(id) {
  const t = await Task.findById(id)
    .populate('assignee_id', 'name')
    .populate('created_by', 'name')
    .lean();
  if (!t) return null;
  const cCount = await Comment.countDocuments({ task_id: t._id });
  return serializeTask(t, cCount);
}

async function getProjectTasks(projectId) {
  const tasks = await Task.find({ project_id: projectId })
    .populate('assignee_id', 'name')
    .populate('created_by', 'name')
    .sort({ position: 1, created_at: 1 })
    .lean();

  const ids = tasks.map((t) => t._id);
  const counts = await Comment.aggregate([
    { $match: { task_id: { $in: ids } } },
    { $group: { _id: '$task_id', c: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((x) => [String(x._id), x.c]));
  return tasks.map((t) => serializeTask(t, countMap.get(String(t._id)) || 0));
}

function serializeSubtasks(taskDoc) {
  return (taskDoc.subtasks || [])
    .slice()
    .sort((a, b) => (a.position || 0) - (b.position || 0))
    .map((s) => ({
      id: String(s._id),
      task_id: String(taskDoc._id),
      title: s.title,
      is_done: s.is_done ? 1 : 0,
      position: s.position || 0,
      created_at: s.created_at,
    }));
}

async function getComment(id) {
  const c = await Comment.findById(id).populate('user_id', 'name').lean();
  if (!c) return null;
  return {
    id: String(c._id),
    task_id: String(c.task_id),
    user_id: c.user_id ? String(c.user_id._id || c.user_id) : null,
    user_name: c.user_id && c.user_id.name ? c.user_id.name : 'Deleted user',
    body: c.body,
    created_at: c.created_at,
  };
}

async function logActivity(projectId, userId, action) {
  const doc = await ActivityLog.create({ project_id: projectId, user_id: userId || null, action });
  const populated = await ActivityLog.findById(doc._id).populate('user_id', 'name').lean();
  // Trim old activity logs beyond 100
  const old = await ActivityLog.find({ project_id: projectId }).sort({ created_at: -1 }).skip(100).select('_id').lean();
  if (old.length) {
    await ActivityLog.deleteMany({ _id: { $in: old.map((x) => x._id) } });
  }
  return {
    id: String(populated._id),
    project_id: String(populated.project_id),
    user_id: populated.user_id ? String(populated.user_id._id || populated.user_id) : null,
    user_name: populated.user_id && populated.user_id.name ? populated.user_id.name : 'System',
    action: populated.action,
    created_at: populated.created_at,
  };
}

async function deleteProjectCascade(projectId) {
  await Promise.all([
    Task.deleteMany({ project_id: projectId }),
    Comment.deleteMany({ project_id: projectId }),
    ActivityLog.deleteMany({ project_id: projectId }),
    Project.deleteOne({ _id: projectId }),
  ]);
}

async function audit(adminUser, action, targetType, targetLabel) {
  try {
    await AuditLog.create({
      admin_id: adminUser.id,
      admin_name: adminUser.name,
      action,
      target_type: targetType || '',
      target_label: String(targetLabel || '').slice(0, 200),
    });
  } catch (e) {
    /* audit fail hole main kaj thamano jabe na */
  }
}

module.exports = {
  audit,
  isMember,
  isOwner,
  memberIds,
  serializeTask,
  getTask,
  getProjectTasks,
  serializeSubtasks,
  getComment,
  logActivity,
  deleteProjectCascade,
};
