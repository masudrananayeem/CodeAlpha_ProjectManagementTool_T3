// Socket.io (WebSocket) layer: live board updates + notifications
const { Server } = require('socket.io');
const db = require('./db');
const config = require('./config');
const { userFromToken } = require('./middleware/auth');
const { isMember } = require('./services');

let io = null;

function init(server) {
  io = new Server(server, { cors: { origin: config.CORS_ORIGIN || '*' } });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      socket.user = userFromToken(token || '');
      next();
    } catch (e) {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`);
    socket.on('project:join', (projectId, ack) => {
      const pid = Number(projectId);
      const okay = Number.isInteger(pid) && isMember(pid, socket.user.id);
      if (okay) socket.join(`project:${pid}`);
      if (typeof ack === 'function') ack({ ok: okay });
    });
    socket.on('project:leave', (projectId) => socket.leave(`project:${Number(projectId)}`));
  });
  return io;
}

// user ke notification pathay (DB te save + live push)
function notify(userId, message, projectId, taskId) {
  const info = db
    .prepare('INSERT INTO notifications (user_id, message, project_id, task_id) VALUES (?,?,?,?)')
    .run(userId, message, projectId || null, taskId || null);
  const n = db.prepare('SELECT * FROM notifications WHERE id = ?').get(info.lastInsertRowid);
  if (io) io.to(`user:${userId}`).emit('notification', n);
  return n;
}

function emitProject(projectId, event, payload, byUserId) {
  if (io) io.to(`project:${projectId}`).emit(event, { ...payload, by: byUserId || null });
}

function emitUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}

function leaveProject(userId, projectId) {
  if (io) io.in(`user:${userId}`).socketsLeave(`project:${projectId}`);
}

function closeProjectRoom(projectId) {
  if (io) io.in(`project:${projectId}`).socketsLeave(`project:${projectId}`);
}

// suspend / delete hole user er shob socket connection kete dei
function disconnectUser(userId) {
  if (io) io.in(`user:${userId}`).disconnectSockets(true);
}

module.exports = { init, notify, emitProject, emitUser, leaveProject, closeProjectRoom, disconnectUser };
