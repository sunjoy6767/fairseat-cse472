// HTTP-level tests: the real Express app on an ephemeral port, memory + inline drivers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createTestContext } from './helpers.js';

let server;
let base;

before(async () => {
  const { ctx } = await createTestContext();
  const app = createApp({ getContext: async () => ctx });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

async function login(studentId) {
  const res = await call('POST', '/api/auth/login', { body: { studentId, password: 'fairseat123' } });
  assert.equal(res.status, 200);
  return res.body.token;
}

test('GET /api/health reports driver modes', async () => {
  const res = await call('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.deepEqual(res.body.modes, { data: 'memory', queue: 'inline', auth: 'local', notify: 'console' });
});

test('login rejects a wrong password with the standard error format', async () => {
  const res = await call('POST', '/api/auth/login', { body: { studentId: '2390001', password: 'nope' } });
  assert.equal(res.status, 401);
  assert.deepEqual(Object.keys(res.body), ['error']);
  assert.equal(res.body.error.code, 'invalid_credentials');
  assert.equal(typeof res.body.error.message, 'string');
});

test('protected routes require a bearer token', async () => {
  const res = await call('GET', '/api/me');
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'unauthorized');
});

test('login -> me -> register -> poll -> enrollments -> stats', async () => {
  const token = await login('2390001');

  const me = await call('GET', '/api/me', { token });
  assert.equal(me.body.student.name, 'Nadia Rahman');
  assert.equal(me.body.student.passwordHash, undefined, 'never leak the hash');

  const search = await call('GET', '/api/sections?q=cse305', { token });
  assert.ok(search.body.count >= 1);
  assert.ok(search.body.sections.every((s) => s.courseId === 'CSE305'));
  assert.equal(search.body.sections[0].prereqsMet, true);

  const reg = await call('POST', '/api/register', { token, body: { sectionId: 'CSE305-2' } });
  assert.equal(reg.status, 200, 'inline mode returns the final status');
  assert.equal(reg.body.status, 'confirmed');

  const poll = await call('GET', `/api/register/${reg.body.requestId}`, { token });
  assert.equal(poll.body.status, 'confirmed');

  const other = await login('2390002');
  const forbidden = await call('GET', `/api/register/${reg.body.requestId}`, { token: other });
  assert.equal(forbidden.status, 403);

  const enr = await call('GET', '/api/enrollments', { token });
  assert.equal(enr.body.count, 1);
  assert.equal(enr.body.enrollments[0].section.sectionId, 'CSE305-2');

  const progress = await call('GET', '/api/progress', { token });
  assert.equal(progress.status, 200);
  assert.equal(progress.body.currentEnrollments[0].sectionId, 'CSE305-2');

  const stats = await call('GET', '/api/stats');
  assert.equal(stats.body.overbookCount, 0);
  assert.equal(stats.body.sections.find((s) => s.sectionId === 'CSE305-2').enrolled, 1);
  assert.deepEqual(stats.body.inconsistentSections, []);
});

test('tiny section fills up and then reports full', async () => {
  // CSE104-2 has exactly 1 seat and no prerequisites.
  const a = await call('POST', '/api/register', { token: await login('2390100'), body: { sectionId: 'CSE104-2' } });
  const b = await call('POST', '/api/register', { token: await login('2390101'), body: { sectionId: 'CSE104-2' } });
  assert.equal(a.body.status, 'confirmed');
  assert.equal(b.body.status, 'full');
});

test('unknown routes and bad JSON use the error format', async () => {
  const res = await call('GET', '/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'route_not_found');

  const bad = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, 'invalid_json');
});
