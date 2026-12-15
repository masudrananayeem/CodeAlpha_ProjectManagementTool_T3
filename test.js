// End-to-end smoke test: node test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.DB_FILE = path.join(os.tmpdir(), `pm-test-${Date.now()}.sqlite`);
process.env.PORT = 0;

const { server } = require('./server');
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

    // project
    r = await call('/projects', 'POST', { name: 'Website Redesign', description: 'Q1' }, alice.token);
    assert.strictEqual(r.status, 201); const pid = r.data.project.id; ok('create project');
    r = await call(`/projects/${pid}`, 'GET', null, bob.token);
    assert.strictEqual(r.status, 403); ok('non-member blocked');
    r = await call(`/projects/${pid}/members`, 'POST', { email: 'bob@test.com' }, alice.token);
    assert.strictEqual(r.status, 201); ok('add member');
    r = await call('/notifications', 'GET', null, bob.token);
    assert.strictEqual(r.data.unread, 1); ok('bob got add-to-project notification');

    // sockets
    const bobSock = ioc(base, { auth: { token: bob.token } });
    await new Promise((res) => bobSock.on('connect', res));
    await new Promise((res) => bobSock.emit('project:join', pid, res));
    const events = [];
    ['task:created', 'task:updated', 'comment:created', 'notification', 'task:deleted'].forEach((e) =>
      bobSock.on(e, (p) => events.push({ e, p })));

    // tasks
    r = await call(`/projects/${pid}/tasks`, 'POST', { title: 'Design homepage', assignee_id: bob.user.id, priority: 'high' }, alice.token);
    assert.strictEqual(r.status, 201); const tid = r.data.task.id; ok('create task + assign');
    await wait(150);
    assert(events.some((x) => x.e === 'task:created'), 'bob should receive task:created'); ok('realtime task:created received');
    assert(events.some((x) => x.e === 'notification'), 'bob should receive notification'); ok('realtime assign notification received');

    r = await call(`/tasks/${tid}`, 'PUT', { status: 'inprogress' }, bob.token);
    assert.strictEqual(r.data.task.status, 'inprogress'); ok('move task');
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

    // input validation (used to crash with HTTP 500)
    r = await call('/auth/register', 'POST', { name: '   ', email: 'ws@test.com', password: 'secret1' });
    assert.strictEqual(r.status, 400); ok('blank name rejected');
    r = await call('/auth/register', 'POST', { name: 'N', email: 'n@test.com', password: 1234567 });
    assert.strictEqual(r.status, 400); ok('non-string password rejected (no 500)');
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
    r = await call(`/projects/${pid}`, 'PUT', { name: 'Redesign v2', description: 'Updated' }, alice.token);
    assert.strictEqual(r.data.project.name, 'Redesign v2'); ok('owner edits project');
    r = await call(`/projects/${pid}`, 'PUT', { name: 123 }, alice.token);
    assert.strictEqual(r.status, 400); ok('non-string project name rejected');

    // clear / reassign assignee, update fields
    r = await call(`/tasks/${tid}`, 'PUT', { assignee_id: null, priority: 'low', due_date: '2030-01-31', description: 'd' }, alice.token);
    assert.strictEqual(r.data.task.assignee_id, null);
    assert.strictEqual(r.data.task.priority, 'low');
    assert.strictEqual(r.data.task.due_date, '2030-01-31'); ok('update task fields + unassign');

    // comments: delete rules + notifications read
    r = await call(`/tasks/${tid}`, 'GET', null, alice.token);
    const cid = r.data.comments[0].id; // written by bob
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
    assert.strictEqual(r.status, 404); ok('remove non-member -> 404 (no 500)');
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
    // put bob back for the permission checks below
    await call(`/projects/${pid}/members`, 'POST', { email: 'bob@test.com' }, alice.token);

    // permissions
    r = await call(`/projects/${pid}`, 'DELETE', null, bob.token);
    assert.strictEqual(r.status, 403); ok('only owner can delete project');
    r = await call(`/projects/${pid}`, 'DELETE', null, alice.token);
    assert.strictEqual(r.status, 200); ok('owner deletes project');

    bobSock.close();
    console.log(`\nAll ${passed} checks passed.`);
    server.close();
    process.exit(0);
  } catch (e) {
    console.error('\nTEST FAILED:', e);
    process.exit(1);
  }
});
