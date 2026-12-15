// End-to-end test suite: npm test
const os = require('os');
const path = require('path');
process.env.DB_FILE = path.join(os.tmpdir(), `pm-test-${Date.now()}.sqlite`);
process.env.PORT = 0;
process.env.NODE_ENV = 'test';

const { server } = require('../src/server');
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

server.listen(0, async () => {
  base = `http://localhost:${server.address().port}`;
  try {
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
    await wait(50);
    assert(events.some((x) => x.e === 'presence:update' && x.p.onlineUserIds.includes(bob.user.id)), 'presence update emitted');
    ok('realtime presence update received');

    // tasks + tags + subtasks
    r = await call(`/projects/${pid}/tasks`, 'POST', {
      title: 'Design homepage',
      assignee_id: bob.user.id,
      priority: 'high',
      tags: 'ui, design, ui'
    }, alice.token);
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.data.task.tags, 'ui,design');
    const tid = r.data.task.id; ok('create task with deduplicated tags + assign');
    await wait(150);
    assert(events.some((x) => x.e === 'task:created'), 'bob should receive task:created'); ok('realtime task:created received');
    assert(events.some((x) => x.e === 'notification'), 'bob should receive notification'); ok('realtime assign notification received');

    // subtasks / checklist
    r = await call(`/tasks/${tid}/subtasks`, 'POST', { title: 'Wireframe header' }, bob.token);
    assert.strictEqual(r.status, 201);
    const sub1 = r.data.subtask.id;
    assert.strictEqual(r.data.task.subtask_total, 1);
    assert.strictEqual(r.data.task.subtask_done, 0); ok('add subtask');

    r = await call(`/tasks/${tid}/subtasks/${sub1}`, 'PATCH', { is_done: true }, bob.token);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.subtask.is_done, 1);
    assert.strictEqual(r.data.task.subtask_done, 1); ok('toggle subtask complete');

    r = await call(`/tasks/${tid}`, 'GET', null, alice.token);
    assert.strictEqual(r.data.subtasks.length, 1); ok('fetch task returns subtasks');

    r = await call(`/tasks/${tid}/subtasks/${sub1}`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.task.subtask_total, 0); ok('delete subtask');

    // move task & activity log
    r = await call(`/tasks/${tid}`, 'PUT', { status: 'inprogress' }, bob.token);
    assert.strictEqual(r.data.task.status, 'inprogress'); ok('move task');
    r = await call(`/projects/${pid}`, 'GET', null, alice.token);
    assert(r.data.activity.length >= 3); ok('project activity log recorded');
    r = await call('/notifications', 'GET', null, alice.token);
    assert(r.data.notifications.some((n) => /In Progress/.test(n.message))); ok('creator notified on move');

    r = await call(`/tasks/${tid}/comments`, 'POST', { body: 'Started working!' }, bob.token);
    assert.strictEqual(r.status, 201); ok('add comment');
    r = await call(`/tasks/${tid}`, 'GET', null, alice.token);
    assert.strictEqual(r.data.comments.length, 1); ok('read comments');
    r = await call(`/tasks/${tid}/comments`, 'POST', { body: '   ' }, alice.token);
    assert.strictEqual(r.status, 400); ok('empty comment rejected');

    // reorder
    r = await call(`/projects/${pid}/tasks`, 'POST', { title: 'B' }, alice.token); const t2 = r.data.task.id;
    r = await call(`/projects/${pid}/tasks`, 'POST', { title: 'C' }, alice.token); const t3 = r.data.task.id;
    await call(`/tasks/${t3}`, 'PUT', { position: 0 }, alice.token);
    r = await call(`/projects/${pid}`, 'GET', null, alice.token);
    const todo = r.data.tasks.filter((t) => t.status === 'todo').sort((a, b) => a.position - b.position);
    assert.strictEqual(todo[0].id, t3); ok('reorder inside column');

    r = await call(`/tasks/${tid}`, 'PUT', { status: 'bogus' }, alice.token);
    assert.strictEqual(r.status, 400); ok('invalid status rejected');

    r = await call(`/tasks/${t2}`, 'DELETE', null, bob.token);
    assert.strictEqual(r.status, 200); ok('delete task');

    // input validation
    r = await call('/auth/register', 'POST', { name: '   ', email: 'ws@test.com', password: 'secret1' });
    assert.strictEqual(r.status, 400); ok('blank name rejected');
    r = await call('/auth/register', 'POST', { name: 'N', email: 'n@test.com', password: 1234567 });
    assert.strictEqual(r.status, 400); ok('non-string password rejected');
    r = await call('/auth/login', 'POST', { email: 'alice@test.com', password: 123 });
    assert.strictEqual(r.status, 400); ok('non-string login password rejected');
    const bad = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    assert.strictEqual(bad.status, 400);
    assert((await bad.json()).error); ok('malformed JSON returns JSON error');
    r = await call(`/projects/${pid}/tasks`, 'POST', { title: 'x', due_date: 'garbage' }, alice.token);
    assert.strictEqual(r.status, 400); ok('invalid due date rejected');
    r = await call(`/tasks/${tid}`, 'PUT', { position: 'abc' }, alice.token);
    assert.strictEqual(r.status, 400); ok('invalid position rejected');
    r = await call(`/tasks/${tid}`, 'PUT', { title: {} }, alice.token);
    assert.strictEqual(r.status, 400); ok('non-string title rejected');
    r = await call(`/tasks/${tid}/comments`, 'POST', { body: { a: 1 } }, alice.token);
    assert.strictEqual(r.status, 400); ok('non-string comment rejected');
    r = await call('/projects/99999', 'GET', null, alice.token);
    assert.strictEqual(r.status, 404); ok('missing project -> 404');

    // project edit
    r = await call(`/projects/${pid}`, 'PUT', { name: 'Redesign v2', description: 'Updated' }, bob.token);
    assert.strictEqual(r.status, 403); ok('member cannot edit project');
    r = await call(`/projects/${pid}`, 'PUT', { name: 'Redesign v2', description: 'Updated', color: '#10b981' }, alice.token);
    assert.strictEqual(r.data.project.name, 'Redesign v2');
    assert.strictEqual(r.data.project.color, '#10b981'); ok('owner edits project');
    r = await call(`/projects/${pid}`, 'PUT', { name: 123 }, alice.token);
    assert.strictEqual(r.status, 400); ok('non-string project name rejected');

    // clear / reassign assignee, update fields
    r = await call(`/tasks/${tid}`, 'PUT', { assignee_id: null, priority: 'low', due_date: '2030-01-31', description: 'd', tags: '' }, alice.token);
    assert.strictEqual(r.data.task.assignee_id, null);
    assert.strictEqual(r.data.task.priority, 'low');
    assert.strictEqual(r.data.task.due_date, '2030-01-31'); ok('update task fields + unassign');

    // comments: delete rules + notifications read
    r = await call(`/tasks/${tid}`, 'GET', null, alice.token);
    const cid = r.data.comments[0].id;
    const c2 = (await call(`/tasks/${tid}/comments`, 'POST', { body: 'alice says hi' }, alice.token)).data.comment;
    r = await call(`/comments/${c2.id}`, 'DELETE', null, bob.token);
    assert.strictEqual(r.status, 403); ok('member cannot delete others comment');
    r = await call(`/comments/${cid}`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 200); ok('owner can delete any comment');
    r = await call('/notifications/read', 'POST', null, bob.token);
    r = await call('/notifications', 'GET', null, bob.token);
    assert.strictEqual(r.data.unread, 0); ok('mark notifications read');

    // removing a member
    r = await call(`/projects/${pid}/members/99999`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 404); ok('remove non-member -> 404');
    r = await call(`/projects/${pid}/members/${alice.user.id}`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 400); ok('owner cannot remove self');
    const removedEvt = new Promise((res) => bobSock.once('project:removed', res));
    r = await call(`/projects/${pid}/members/${bob.user.id}`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 200); ok('owner removes member');
    await removedEvt; ok('removed member gets project:removed event');
    const before = events.length;
    await call(`/projects/${pid}/tasks`, 'POST', { title: 'after removal' }, alice.token);
    await wait(200);
    assert(!events.slice(before).some((x) => x.e === 'task:created'), 'removed member must not get project events');
    ok('removed member stops receiving realtime events');
    r = await call(`/projects/${pid}`, 'GET', null, bob.token);
    assert.strictEqual(r.status, 403); ok('removed member loses access');
    await call(`/projects/${pid}/members`, 'POST', { email: 'bob@test.com' }, alice.token);

    // permissions
    r = await call(`/projects/${pid}`, 'DELETE', null, bob.token);
    assert.strictEqual(r.status, 403); ok('only owner can delete project');
    r = await call(`/projects/${pid}`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 200); ok('owner deletes project');

    // admin, roles, suspend, password, leave
    r = await call('/admin/stats', 'GET', null, alice.token);
    assert.strictEqual(r.status, 403); ok('normal user cannot open admin API');
    r = await call('/admin/stats');
    assert.strictEqual(r.status, 401); ok('admin API needs login');
    r = await call('/auth/login', 'POST', { email: 'admin@taskflow.local', password: 'Admin@123' });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.data.user.role, 'admin');
    const admin = r.data; ok('default admin can login');
    r = await call('/admin/stats', 'GET', null, admin.token);
    assert.strictEqual(r.status, 200); assert(r.data.totals.users >= 3); ok('admin stats');
    r = await call('/admin/users?q=alice', 'GET', null, admin.token);
    assert.strictEqual(r.data.users.length, 1); assert.strictEqual(r.data.total, 1); ok('admin user search');
    r = await call('/admin/users?q=%25', 'GET', null, admin.token);
    assert.strictEqual(r.data.users.length, 0); ok('LIKE wildcard is escaped in search');
    r = await call(`/admin/users/${admin.user.id}`, 'PATCH', { is_active: false }, admin.token);
    assert.strictEqual(r.status, 400); ok('admin cannot suspend self');
    r = await call(`/admin/users/${admin.user.id}`, 'DELETE', null, admin.token);
    assert.strictEqual(r.status, 400); ok('admin cannot delete self');
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { role: 'superman' }, admin.token);
    assert.strictEqual(r.status, 400); ok('invalid role rejected');

    // suspend bob
    r = await call('/projects', 'POST', { name: 'Admin Test' }, alice.token); const pid2 = r.data.project.id;
    await call(`/projects/${pid2}/members`, 'POST', { email: 'bob@test.com' }, alice.token);
    const bobSock2 = ioc(base, { auth: { token: bob.token } });
    await new Promise((res) => bobSock2.on('connect', res));
    const dropped = new Promise((res) => bobSock2.on('disconnect', res));
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { is_active: false }, admin.token);
    assert.strictEqual(r.data.user.is_active, 0); ok('admin suspends user');
    await dropped; ok('suspended user socket disconnected');
    r = await call('/projects', 'GET', null, bob.token);
    assert.strictEqual(r.status, 401); ok('suspended user token rejected');
    r = await call('/auth/login', 'POST', { email: 'bob@test.com', password: 'secret2' });
    assert.strictEqual(r.status, 403); ok('suspended user cannot login');
    r = await call(`/projects/${pid2}/members`, 'POST', { email: 'bob@test.com' }, alice.token);
    assert.strictEqual(r.status, 404); ok('suspended user cannot be added to a project');
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { is_active: true }, admin.token);
    assert.strictEqual(r.data.user.is_active, 1); ok('admin re-activates user');

    // admin password reset + role change
    r = await call(`/admin/users/${bob.user.id}/reset-password`, 'POST', { new_password: 'abc' }, admin.token);
    assert.strictEqual(r.status, 400); ok('short reset password rejected');
    r = await call(`/admin/users/${bob.user.id}/reset-password`, 'POST', { new_password: 'newpass9' }, admin.token);
    assert.strictEqual(r.status, 200); ok('admin resets password');
    r = await call('/auth/login', 'POST', { email: 'bob@test.com', password: 'newpass9' });
    assert.strictEqual(r.status, 200); const bob2 = r.data; ok('login with reset password');
    r = await call(`/admin/users/${bob.user.id}`, 'PATCH', { role: 'admin' }, admin.token);
    assert.strictEqual(r.data.user.role, 'admin'); ok('admin promotes user');
    r = await call('/admin/stats', 'GET', null, bob2.token);
    assert.strictEqual(r.status, 200); ok('promoted user gets admin access immediately');
    await call(`/admin/users/${bob.user.id}`, 'PATCH', { role: 'user' }, admin.token);

    // admin projects
    r = await call('/admin/projects?q=Admin', 'GET', null, admin.token);
    assert(r.data.projects.some((p) => p.id === pid2)); ok('admin lists all projects');
    r = await call(`/admin/projects/${pid2}`, 'GET', null, admin.token);
    assert.strictEqual(r.data.members.length, 2); ok('admin project details');

    // member leave
    r = await call(`/projects/${pid2}/leave`, 'POST', null, alice.token);
    assert.strictEqual(r.status, 400); ok('owner cannot leave own project');
    r = await call(`/projects/${pid2}/leave`, 'POST', null, bob2.token);
    assert.strictEqual(r.status, 200); ok('member leaves project');
    r = await call(`/projects/${pid2}`, 'GET', null, bob2.token);
    assert.strictEqual(r.status, 403); ok('left member loses access');

    // profile + password
    r = await call('/auth/password', 'PUT', { current_password: 'nope', new_password: 'another1' }, alice.token);
    assert.strictEqual(r.status, 400); ok('wrong current password rejected');
    r = await call('/auth/password', 'PUT', { current_password: 'secret1', new_password: 'another1' }, alice.token);
    assert.strictEqual(r.status, 200); ok('user changes password');
    r = await call('/auth/login', 'POST', { email: 'alice@test.com', password: 'another1' });
    assert.strictEqual(r.status, 200); ok('login with changed password');
    r = await call('/auth/me', 'PUT', { name: 'Alice Updated' }, alice.token);
    assert.strictEqual(r.data.user.name, 'Alice Updated'); ok('update profile name');
    r = await call(`/projects/${pid2}`, 'PUT', { name: 'x'.repeat(200) }, alice.token);
    assert.strictEqual(r.status, 400); ok('too long project name rejected');
    r = await call('/projects/abc', 'GET', null, alice.token);
    assert.strictEqual(r.status, 404); ok('non-numeric id -> 404');
    r = await call('/tasks/mine/list', 'GET', null, alice.token);
    assert.strictEqual(r.status, 200); ok('my assigned tasks endpoint');
    r = await call('/notifications', 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 200); ok('clear notifications');

    // deleting a user removes their projects
    r = await call(`/admin/projects/${pid2}`, 'DELETE', null, admin.token);
    assert.strictEqual(r.status, 200); ok('admin deletes project');
    r = await call(`/admin/users/${bob.user.id}`, 'DELETE', null, admin.token);
    assert.strictEqual(r.status, 200); ok('admin deletes user');
    r = await call('/auth/login', 'POST', { email: 'bob@test.com', password: 'newpass9' });
    assert.strictEqual(r.status, 401); ok('deleted user cannot login');

    bobSock2.close();
    bobSock.close();
    console.log(`\nAll ${passed} checks passed.`);
    server.close();
    process.exit(0);
  } catch (e) {
    console.error('\nTEST FAILED:', e);
    process.exit(1);
  }
});
