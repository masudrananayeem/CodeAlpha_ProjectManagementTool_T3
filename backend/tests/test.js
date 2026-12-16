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


    // ---------- v4.1 extra coverage: health, admin, suspend, delete-user safety ----------
    r = await call('/health');
    assert.strictEqual(r.status, 200); assert.strictEqual(r.data.ok, true); ok('health endpoint');
    r = await call('/projects', 'POST', '{bad json', alice.token);
    assert.strictEqual(r.status, 400); ok('malformed JSON -> 400 JSON error');
    r = await call('/does-not-exist', 'GET', null, alice.token);
    assert.strictEqual(r.status, 404); ok('unknown API route -> 404');
    r = await call('/projects/not-an-id', 'GET', null, alice.token);
    assert.strictEqual(r.status, 404); ok('invalid id -> 404');
    r = await call('/admin/stats', 'GET', null, alice.token);
    assert.strictEqual(r.status, 403); ok('normal user cannot open admin API');
    r = await call('/admin/stats');
    assert.strictEqual(r.status, 401); ok('admin API needs login');
    r = await call('/admin/users?q=alice', 'GET', null, admin.token);
    assert.strictEqual(r.data.users.length, 1); ok('admin user search');
    r = await call('/admin/users?q=.*', 'GET', null, admin.token);
    assert.strictEqual(r.data.users.length, 0); ok('regex characters in search are escaped');
    r = await call(`/admin/users/${admin.user.id}`, 'PATCH', { is_active: false }, admin.token);
    assert.strictEqual(r.status, 400); ok('admin cannot suspend self');
    r = await call(`/admin/users/${admin.user.id}`, 'DELETE', null, admin.token);
    assert.strictEqual(r.status, 400); ok('admin cannot delete self');
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { role: 'superman' }, admin.token);
    assert.strictEqual(r.status, 400); ok('invalid role rejected');

    // profile + password + my tasks + notifications
    r = await call('/auth/me', 'PUT', { name: 'Alice Updated' }, alice.token);
    assert.strictEqual(r.data.user.name, 'Alice Updated'); ok('update profile name');
    r = await call('/auth/password', 'PUT', { current_password: 'nope', new_password: 'another1' }, alice.token);
    assert.strictEqual(r.status, 400); ok('wrong current password rejected');
    r = await call('/auth/password', 'PUT', { current_password: 'secret1', new_password: 'another1' }, alice.token);
    assert.strictEqual(r.status, 200); ok('user changes password');
    r = await call('/auth/login', 'POST', { email: 'alice@test.com', password: 'another1' });
    assert.strictEqual(r.status, 200); ok('login with changed password');
    r = await call('/tasks/mine/list', 'GET', null, bob.token);
    assert(r.data.tasks.some((t) => t.id === tid)); ok('my tasks lists assigned tasks across projects');
    r = await call('/notifications/read', 'POST', null, bob.token);
    r = await call('/notifications', 'GET', null, bob.token);
    assert.strictEqual(r.data.unread, 0); ok('mark notifications read');
    r = await call('/notifications', 'DELETE', null, bob.token);
    r = await call('/notifications', 'GET', null, bob.token);
    assert.strictEqual(r.data.notifications.length, 0); ok('clear notifications');

    // ---------- pagination ----------
    for (let i = 1; i <= 25; i++) await call('/projects', 'POST', { name: 'Bulk ' + String(i).padStart(2, '0') }, alice.token);
    r = await call('/projects?page=1&limit=10', 'GET', null, alice.token);
    assert.strictEqual(r.data.projects.length, 10); assert(r.data.total >= 25); assert.strictEqual(r.data.page, 1); ok('projects: first page honours limit');
    const firstIds = r.data.projects.map((p) => p.id);
    r = await call('/projects?page=2&limit=10', 'GET', null, alice.token);
    assert.strictEqual(r.data.projects.length, 10); assert(r.data.projects.every((p) => !firstIds.includes(p.id))); ok('projects: pages do not overlap');
    r = await call('/projects?page=9999&limit=10', 'GET', null, alice.token);
    assert.strictEqual(r.data.page, r.data.pages); assert(r.data.projects.length > 0); ok('projects: page past the end clamps to last page');
    r = await call('/projects?q=bulk 2&limit=50', 'GET', null, alice.token);
    assert(r.data.total >= 6 && r.data.projects.every((p) => /bulk 2/i.test(p.name))); ok('projects: search is applied server-side');
    r = await call('/projects?role=shared&limit=50', 'GET', null, alice.token);
    assert(r.data.projects.every((p) => p.owner_id !== alice.user.id)); ok('projects: role filter');
    r = await call('/projects?limit=100000', 'GET', null, alice.token);
    assert(r.data.limit <= 100); ok('projects: limit is capped');
    r = await call('/projects/summary', 'GET', null, alice.token);
    assert(r.data.projects >= 26 && r.data.owned >= 25 && typeof r.data.tasks === 'number'); ok('projects summary totals');
    r = await call('/tasks/mine/count', 'GET', null, bob.token);
    assert(typeof r.data.open === 'number'); ok('my tasks count endpoint');
    r = await call('/tasks/mine/list?page=1&limit=1&status=all', 'GET', null, bob.token);
    assert.strictEqual(r.data.tasks.length <= 1, true); assert(typeof r.data.pages === 'number'); ok('my tasks list is paginated');
    r = await call('/admin/users?limit=2&page=1', 'GET', null, admin.token);
    assert.strictEqual(r.data.users.length, 2); assert(r.data.pages >= 2); ok('admin users paginated');
    r = await call('/admin/users?role=admin', 'GET', null, admin.token);
    assert(r.data.users.length >= 1 && r.data.users.every((u) => u.role === 'admin')); ok('admin users role filter');
    r = await call('/admin/projects?limit=10&page=2', 'GET', null, admin.token);
    assert.strictEqual(r.data.page, 2); assert(r.data.total >= 26); ok('admin projects paginated');
    r = await call(`/admin/projects/${pid}?limit=1&page=1`, 'GET', null, admin.token);
    assert(typeof r.data.task_total === 'number' && r.data.tasks.length <= 1); ok('admin project tasks paginated');
    r = await call('/notifications?limit=1&page=1', 'GET', null, alice.token);
    assert(typeof r.data.total === 'number' && typeof r.data.pages === 'number'); ok('notifications paginated');

    // ---------- admin full control ----------
    r = await call('/admin/users', 'POST', { name: 'Dave', email: 'dave@test.com', password: 'secret3', role: 'user' }, admin.token);
    assert.strictEqual(r.status, 201); const dave = r.data.user; ok('admin creates user');
    r = await call('/admin/users', 'POST', { name: 'Dave2', email: 'dave@test.com', password: 'secret3' }, admin.token);
    assert.strictEqual(r.status, 409); ok('admin create user: duplicate email rejected');
    r = await call('/admin/users', 'POST', { name: 'X', email: 'x@test.com', password: 'secret3' }, alice.token);
    assert.strictEqual(r.status, 403); ok('normal user cannot create users');
    r = await call(`/admin/users/${dave.id}`, 'PATCH', { name: 'Dave B', email: 'dave.b@test.com' }, admin.token);
    assert.strictEqual(r.data.user.email, 'dave.b@test.com'); ok('admin edits user name/email');
    r = await call(`/admin/users/${dave.id}`, 'PATCH', { email: 'alice@test.com' }, admin.token);
    assert.strictEqual(r.status, 409); ok('admin edit: email must stay unique');
    r = await call('/projects', 'POST', { name: 'Admin Control Test' }, alice.token); const pid2 = r.data.project.id;
    r = await call(`/projects/${pid2}/tasks`, 'POST', { title: 'Moderated task', status: 'todo' }, alice.token); const tid2 = r.data.task.id;
    r = await call(`/admin/projects/${pid2}/members`, 'POST', { email: 'dave.b@test.com' }, admin.token);
    assert.strictEqual(r.status, 201); ok('admin adds project member');
    r = await call(`/admin/projects/${pid2}`, 'PATCH', { name: 'Renamed By Admin', owner_id: dave.id }, admin.token);
    assert.strictEqual(r.status, 200); ok('admin edits project and transfers ownership');
    r = await call(`/admin/projects/${pid2}`, 'GET', null, admin.token);
    assert.strictEqual(r.data.project.name, 'Renamed By Admin'); assert.strictEqual(r.data.project.owner_name, 'Dave B'); ok('ownership change persisted');
    r = await call(`/admin/projects/${pid2}/members/${dave.id}`, 'DELETE', null, admin.token);
    assert.strictEqual(r.status, 400); ok('admin cannot remove the project owner');
    r = await call(`/admin/tasks/${tid2}`, 'PATCH', { priority: 'high', status: 'review' }, admin.token);
    assert.strictEqual(r.data.task.priority, 'high'); ok('admin moderates task');
    r = await call('/admin/broadcast', 'POST', { message: 'Maintenance tonight', audience: 'all' }, admin.token);
    assert.strictEqual(r.status, 201); assert(r.data.sent >= 3); ok('admin broadcast');
    r = await call('/notifications?filter=unread', 'GET', null, alice.token);
    assert(r.data.notifications.some((n) => /Maintenance tonight/.test(n.message))); ok('broadcast reaches users');
    r = await call('/admin/audit?limit=5', 'GET', null, admin.token);
    assert(r.data.logs.length > 0 && r.data.total >= 5); ok('audit log records admin actions');
    r = await call('/admin/audit', 'GET', null, alice.token);
    assert.strictEqual(r.status, 403); ok('audit log is admin only');

    // suspend flow (token, socket, login)
    const bobSock2 = ioc(base, { auth: { token: bob.token } });
    await new Promise((res) => bobSock2.on('connect', res));
    const dropped = new Promise((res) => bobSock2.on('disconnect', res));
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { is_active: false }, admin.token);
    assert.strictEqual(r.status, 200); ok('admin suspends user');
    await dropped; ok('suspended user socket disconnected');
    r = await call('/projects', 'GET', null, bob.token);
    assert.strictEqual(r.status, 401); ok('suspended user token rejected');
    r = await call('/auth/login', 'POST', { email: 'bob@test.com', password: 'secret2' });
    assert.strictEqual(r.status, 403); ok('suspended user cannot login');
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { is_active: true }, admin.token);
    assert.strictEqual(r.status, 200); ok('admin re-activates user');
    r = await call(`/admin/users/${bob.user.id}/reset-password`, 'POST', { new_password: 'abc' }, admin.token);
    assert.strictEqual(r.status, 400); ok('short reset password rejected');
    r = await call(`/admin/users/${bob.user.id}/reset-password`, 'POST', { new_password: 'newpass9' }, admin.token);
    assert.strictEqual(r.status, 200); ok('admin resets password');
    r = await call('/auth/login', 'POST', { email: 'bob@test.com', password: 'newpass9' });
    assert.strictEqual(r.status, 200); const bob2 = r.data; ok('login with reset password');
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { role: 'admin' }, admin.token);
    r = await call('/admin/stats', 'GET', null, bob2.token);
    assert.strictEqual(r.status, 200); ok('promoted user gets admin access');
    await call(`/admin/users/${bob.user.id}`, 'PATCH', { role: 'user' }, admin.token);
    r = await call('/admin/stats', 'GET', null, bob2.token);
    assert.strictEqual(r.status, 403); ok('demoted user loses admin access');

    // admin project views
    r = await call('/admin/projects?q=website', 'GET', null, admin.token);
    assert(r.data.projects.some((p) => p.id === pid)); ok('admin lists all projects');
    r = await call(`/admin/projects/${pid}`, 'GET', null, admin.token);
    assert.strictEqual(r.data.members.length, 2); ok('admin project details');

    // REGRESSION: deleting a user must not break boards/tasks that still reference them
    r = await call(`/projects/${pid}/tasks`, 'POST', { title: 'Bob created this' }, bob2.token);
    const bobTask = r.data.task.id;
    r = await call(`/tasks/${bobTask}/comments`, 'POST', { body: 'comment from bob' }, bob2.token);
    assert.strictEqual(r.status, 201);
    r = await call(`/admin/users/${bob.user.id}`, 'DELETE', null, admin.token);
    assert.strictEqual(r.status, 200); ok('admin deletes user');
    r = await call('/auth/login', 'POST', { email: 'bob@test.com', password: 'newpass9' });
    assert.strictEqual(r.status, 401); ok('deleted user cannot login');
    r = await call(`/projects/${pid}`, 'GET', null, alice.token);
    assert.strictEqual(r.status, 200);
    const orphan = r.data.tasks.find((t) => t.id === bobTask);
    assert(orphan && orphan.creator_name === 'Deleted user'); ok('board still loads after creator was deleted');
    r = await call(`/tasks/${bobTask}`, 'GET', null, alice.token);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.comments[0].user_name, 'Deleted user'); ok('task opens, comments by deleted user shown safely');
    r = await call(`/tasks/${bobTask}`, 'PUT', { status: 'done' }, alice.token);
    assert.strictEqual(r.status, 200); ok('task owned by deleted user can still be moved');
    r = await call(`/tasks/${bobTask}/comments`, 'POST', { body: 'still works' }, alice.token);
    assert.strictEqual(r.status, 201); ok('commenting on deleted-creator task works');
    r = await call('/tasks/mine/list', 'GET', null, alice.token);
    assert.strictEqual(r.status, 200); ok('my tasks fine after user deletion');
    r = await call('/admin/stats', 'GET', null, admin.token);
    assert.strictEqual(r.status, 200); ok('admin stats fine after user deletion');
    r = await call('/projects', 'GET', null, bob2.token);
    assert.strictEqual(r.status, 401); ok('deleted user token rejected');

    // member leave + owner delete + admin delete project
    r = await call('/projects', 'POST', { name: 'Leave Test' }, alice.token); const pid3 = r.data.project.id;
    r = await call('/auth/register', 'POST', { name: 'Carol', email: 'carol@test.com', password: 'secret3' }); const carol = r.data;
    await call(`/projects/${pid3}/members`, 'POST', { email: 'carol@test.com' }, alice.token);
    r = await call(`/projects/${pid3}/leave`, 'POST', null, alice.token);
    assert.strictEqual(r.status, 400); ok('owner cannot leave own project');
    r = await call(`/projects/${pid3}/leave`, 'POST', null, carol.token);
    assert.strictEqual(r.status, 200); ok('member leaves project');
    r = await call(`/projects/${pid3}`, 'GET', null, carol.token);
    assert.strictEqual(r.status, 403); ok('left member loses access');
    r = await call(`/admin/projects/${pid3}`, 'DELETE', null, admin.token);
    assert.strictEqual(r.status, 200); ok('admin deletes project');
    r = await call(`/projects/${pid3}`, 'GET', null, alice.token);
    assert.strictEqual(r.status, 404); ok('deleted project is gone');
    bobSock2.close();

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
