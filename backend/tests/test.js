// End-to-end test suite (MongoDB): npm test
process.env.PORT = 0;
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/taskflow_test';

const { server, connectDB } = require('../src/server');
const { mongoose } = require('../src/db');
const { io: ioc } = require('socket.io-client');
const assert = require('assert');

let base;
async function call(p, method = 'GET', body, token) {
  const r = await fetch(base + '/api' + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const ok = (name) => { passed++; console.log('  PASS', name); };

(async () => {
  try {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    // re-seed default admin after dropping test DB
    const { User } = require('../src/models');
    const bcrypt = require('bcryptjs');
    const config = require('../src/config');
    await User.create({
      name: 'Admin',
      email: config.ADMIN_EMAIL,
      password_hash: bcrypt.hashSync(config.ADMIN_PASSWORD, 10),
      role: 'admin',
      is_active: true,
    });

    await new Promise((res) => server.listen(0, res));
    base = `http://localhost:${server.address().port}`;

    // auth
    let r = await call('/auth/register', 'POST', { name: 'Alice', email: 'alice@test.com', password: 'secret1' });
    assert.strictEqual(r.status, 201); const alice = r.data; ok('register alice');
    r = await call('/auth/register', 'POST', { name: 'Bob', email: 'bob@test.com', password: 'secret2' });
    const bob = r.data; ok('register bob');
    r = await call('/auth/register', 'POST', { name: 'Al', email: 'alice@test.com', password: 'secret1' });
    assert.strictEqual(r.status, 409); ok('duplicate email rejected');
    r = await call('/auth/login', 'POST', { email: 'alice@test.com', password: 'wrong' });
    assert.strictEqual(r.status, 401); ok('wrong password rejected');
    r = await call('/auth/login', 'POST', { email: 'alice@test.com', password: 'secret1' });
    assert.strictEqual(r.status, 200); ok('login');
    r = await call('/projects');
    assert.strictEqual(r.status, 401); ok('unauthenticated blocked');

    // project with color
    r = await call('/projects', 'POST', { name: 'Website Redesign', description: 'Q1', color: '#0ea5e9' }, alice.token);
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.data.project.color, '#0ea5e9');
    const pid = r.data.project.id; ok('create project with theme color');

    r = await call(`/projects/${pid}`, 'GET', null, bob.token);
    assert.strictEqual(r.status, 403); ok('non-member blocked');
    r = await call(`/projects/${pid}/members`, 'POST', { email: 'bob@test.com' }, alice.token);
    assert.strictEqual(r.status, 201); ok('add member');
    r = await call('/notifications', 'GET', null, bob.token);
    assert.strictEqual(r.data.unread, 1); ok('bob got add-to-project notification');

    // sockets + presence
    const bobSock = ioc(base, { auth: { token: bob.token } });
    await new Promise((res) => bobSock.on('connect', res));
    const events = [];
    ['task:created', 'task:updated', 'comment:created', 'notification', 'task:deleted', 'presence:update'].forEach((e) =>
      bobSock.on(e, (p) => events.push({ e, p })));
    await new Promise((res) => bobSock.emit('project:join', pid, res));
    await wait(60);
    assert(events.some((x) => x.e === 'presence:update' && x.p.onlineUserIds.includes(bob.user.id)));
    ok('realtime presence update received');

    // tasks + tags + subtasks
    r = await call(`/projects/${pid}/tasks`, 'POST', {
      title: 'Design homepage',
      assignee_id: bob.user.id,
      priority: 'high',
      tags: 'ui, design, ui',
    }, alice.token);
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.data.task.tags, 'ui,design');
    const tid = r.data.task.id; ok('create task with deduplicated tags + assign');
    await wait(150);
    assert(events.some((x) => x.e === 'task:created')); ok('realtime task:created received');
    assert(events.some((x) => x.e === 'notification')); ok('realtime assign notification received');

    // subtasks
    r = await call(`/tasks/${tid}/subtasks`, 'POST', { title: 'Wireframe header' }, bob.token);
    assert.strictEqual(r.status, 201);
    const sub1 = r.data.subtask.id;
    assert.strictEqual(r.data.task.subtask_total, 1); ok('add subtask');
    r = await call(`/tasks/${tid}/subtasks/${sub1}`, 'PATCH', { is_done: true }, bob.token);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.task.subtask_done, 1); ok('toggle subtask complete');
    r = await call(`/tasks/${tid}/subtasks/${sub1}`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.task.subtask_total, 0); ok('delete subtask');

    // move task & comments
    r = await call(`/tasks/${tid}`, 'PUT', { status: 'inprogress' }, bob.token);
    assert.strictEqual(r.data.task.status, 'inprogress'); ok('move task');
    r = await call(`/tasks/${tid}/comments`, 'POST', { body: 'Started working!' }, bob.token);
    assert.strictEqual(r.status, 201); ok('add comment');

    // admin
    r = await call('/auth/login', 'POST', { email: 'admin@taskflow.local', password: 'Admin@123' });
    assert.strictEqual(r.status, 200);
    const admin = r.data; ok('default admin login');
    r = await call('/admin/stats', 'GET', null, admin.token);
    assert.strictEqual(r.status, 200);
    assert(r.data.totals.users >= 3); ok('admin stats');

    bobSock.close();
    console.log(`\nAll ${passed} MongoDB end-to-end checks passed.`);
    await mongoose.disconnect();
    server.close();
    process.exit(0);
  } catch (e) {
    console.error('\nTEST FAILED:', e);
    process.exit(1);
  }
})();
