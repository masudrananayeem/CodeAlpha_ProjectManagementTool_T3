const { Server } = require('socket.io');
const config = require('./config');
const { Notification, User } = require('./models');
const { userFromToken } = require('./middleware/auth');
const { isMember } = require('./services');

let io = null;

function init(server) {
  io = new Server(server, {
    cors: {
      origin: config.CORS_ORIGIN || '*',
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      socket.user = await userFromToken(token || '');
      next();
    } catch (e) {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`);

    socket.on('project:join', async (projectId, ack) => {
      const pid = String(projectId || '').trim();
      const okay = pid ? await isMember(pid, socket.user.id) : false;
      if (okay) {
        socket.join(`project:${pid}`);
        broadcastPresence(pid);
      }
      if (typeof ack === 'function') ack({ ok: okay });
    });

    socket.on('project:leave', (projectId) => {
      const pid = String(projectId || '').trim();
      if (pid) {
        socket.leave(`project:${pid}`);
        broadcastPresence(pid);
      }
    });

    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (room.startsWith('project:')) {
          const pid = room.slice(8);
          setTimeout(() => broadcastPresence(pid), 50);
        }
      }
    });
  });

  return io;
}

async function broadcastPresence(projectId) {
  if (!io || !projectId) return;
  try {
    const sockets = await io.in(`project:${projectId}`).fetchSockets();
    const onlineIds = [...new Set(sockets.map((s) => s.user && s.user.id).filter(Boolean))];
    io.to(`project:${projectId}`).emit('presence:update', { projectId, onlineUserIds: onlineIds });
  } catch (e) {
    /* ignore presence errors */
  }
}

async function notify(userId, message, projectId, taskId) {
  // deleted user ke notification pathano hobe na
  if (!(await User.exists({ _id: userId }))) return null;
  const doc = await Notification.create({
    user_id: userId,
    message,
    project_id: projectId || null,
    task_id: taskId || null,
  });
  const n = {
    id: String(doc._id),
    user_id: String(doc.user_id),
    message: doc.message,
    project_id: doc.project_id ? String(doc.project_id) : null,
    task_id: doc.task_id ? String(doc.task_id) : null,
    is_read: doc.is_read ? 1 : 0,
    created_at: doc.created_at,
  };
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
  if (io) {
    io.in(`user:${userId}`).socketsLeave(`project:${projectId}`);
    broadcastPresence(projectId);
  }
}

function closeProjectRoom(projectId) {
  if (io) io.in(`project:${projectId}`).socketsLeave(`project:${projectId}`);
}

function disconnectUser(userId) {
  if (io) io.in(`user:${userId}`).disconnectSockets(true);
}

module.exports = { init, notify, emitProject, emitUser, leaveProject, closeProjectRoom, disconnectUser };
