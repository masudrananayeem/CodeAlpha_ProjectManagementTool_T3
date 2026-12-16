const mongoose = require('mongoose');
const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password_hash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

const projectSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    color: { type: String, default: '#6366f1' },
    owner_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    members: [
      {
        user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        role: { type: String, enum: ['owner', 'member'], default: 'member' },
        joined_at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);
projectSchema.index({ 'members.user_id': 1 });
projectSchema.index({ owner_id: 1 });

const subtaskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    is_done: { type: Boolean, default: false },
    position: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

const taskSchema = new Schema(
  {
    project_id: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    status: { type: String, enum: ['todo', 'inprogress', 'review', 'done'], default: 'todo' },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    due_date: { type: String, default: null },
    tags: { type: String, default: '' },
    assignee_id: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    position: { type: Number, default: 0 },
    subtasks: [subtaskSchema],
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

const commentSchema = new Schema(
  {
    task_id: { type: Schema.Types.ObjectId, ref: 'Task', required: true, index: true },
    project_id: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

const notificationSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    message: { type: String, required: true },
    project_id: { type: Schema.Types.ObjectId, ref: 'Project', default: null },
    task_id: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
    is_read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);
notificationSchema.index({ user_id: 1, is_read: 1 });

const activityLogSchema = new Schema(
  {
    project_id: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

// Admin ja ja kore tar record (who did what)
const auditLogSchema = new Schema(
  {
    admin_id: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    admin_name: { type: String, default: '' },
    action: { type: String, required: true },
    target_type: { type: String, default: '' },
    target_label: { type: String, default: '' },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);
auditLogSchema.index({ created_at: -1 });

module.exports = {
  AuditLog: mongoose.model('AuditLog', auditLogSchema),
  User: mongoose.model('User', userSchema),
  Project: mongoose.model('Project', projectSchema),
  Task: mongoose.model('Task', taskSchema),
  Comment: mongoose.model('Comment', commentSchema),
  Notification: mongoose.model('Notification', notificationSchema),
  ActivityLog: mongoose.model('ActivityLog', activityLogSchema),
};
