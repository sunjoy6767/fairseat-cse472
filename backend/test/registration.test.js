import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext, testSection, studentIds } from './helpers.js';
import { submitRegistration, processRequest } from '../src/services/registration.js';

function tally(results) {
  const counts = {};
  for (const r of results) counts[r.request.status] = (counts[r.request.status] ?? 0) + 1;
  return counts;
}

test('500 concurrent registrations for a 10-seat section: exactly 10 confirmed, 0 seats left, 0 overbooked', async () => {
  const { ctx, notifier } = await createTestContext();
  await ctx.data.putSection(testSection({ capacity: 10, seatsLeft: 10 }));

  const results = await Promise.all(
    studentIds(500).map((studentId) => submitRegistration(ctx, { studentId, sectionId: 'TEST-10' })),
  );

  const counts = tally(results);
  assert.equal(counts.confirmed, 10, 'exactly 10 confirmed');
  assert.equal(counts.full, 490, 'everyone else told the section is full');
  assert.equal(Object.keys(counts).length, 2, `unexpected statuses: ${JSON.stringify(counts)}`);

  const section = await ctx.data.getSection('TEST-10');
  assert.equal(section.seatsLeft, 0);
  const enrolled = (await ctx.data.countEnrollmentsBySection())['TEST-10'];
  assert.equal(enrolled, 10);
  const overbook = Math.max(0, enrolled - section.capacity, -section.seatsLeft);
  assert.equal(overbook, 0);
  assert.equal(notifier.sent.length, 10, 'one confirmation per confirmed seat');
});

test('queued mode with duplicate (at-least-once) delivery and parallel workers never overbooks', async () => {
  // A fake SQS: enqueue only records the message; "workers" process later.
  const messages = [];
  const fakeQueue = { name: 'fake-sqs', inline: false, async enqueue(m) { messages.push(m); }, async info() { return {}; } };
  const { ctx, notifier } = await createTestContext({ queue: fakeQueue });
  await ctx.data.putSection(testSection({ capacity: 10, seatsLeft: 10 }));

  const submitted = await Promise.all(studentIds(200).map((studentId) => submitRegistration(ctx, { studentId, sectionId: 'TEST-10' })));
  assert.ok(submitted.every((r) => r.httpStatus === 202 && r.request.status === 'queued'));
  assert.equal(messages.length, 200);

  // Every message is delivered TWICE, all processed concurrently (3 "workers" racing).
  const deliveries = [...messages, ...messages].sort(() => Math.random() - 0.5);
  await Promise.all(deliveries.map((m) => processRequest(ctx, m)));

  const finals = await Promise.all(messages.map((m) => ctx.data.getRequest(m.requestId)));
  const confirmed = finals.filter((r) => r.status === 'confirmed').length;
  const full = finals.filter((r) => r.status === 'full').length;
  assert.equal(confirmed, 10);
  assert.equal(full, 190);
  assert.equal((await ctx.data.getSection('TEST-10')).seatsLeft, 0);
  assert.equal((await ctx.data.countEnrollmentsBySection())['TEST-10'], 10);
  assert.equal(notifier.sent.length, 10, 'redelivery must not send a second email');
});

test('a duplicate registration is blocked and does not consume a second seat', async () => {
  const { ctx } = await createTestContext();
  await ctx.data.putSection(testSection({ capacity: 5, seatsLeft: 5 }));

  const first = await submitRegistration(ctx, { studentId: '2390001', sectionId: 'TEST-10' });
  const second = await submitRegistration(ctx, { studentId: '2390001', sectionId: 'TEST-10' });

  assert.equal(first.request.status, 'confirmed');
  assert.equal(second.request.status, 'duplicate');
  assert.equal((await ctx.data.getSection('TEST-10')).seatsLeft, 4);
  assert.equal((await ctx.data.listEnrollmentsByStudent('2390001')).length, 1);
});

test('concurrent duplicate clicks by the same student give exactly one seat', async () => {
  const { ctx } = await createTestContext();
  await ctx.data.putSection(testSection({ capacity: 5, seatsLeft: 5 }));
  const results = await Promise.all(
    Array.from({ length: 20 }, () => submitRegistration(ctx, { studentId: '2390005', sectionId: 'TEST-10' })),
  );
  const counts = tally(results);
  assert.equal(counts.confirmed, 1);
  assert.equal(counts.duplicate, 19);
  assert.equal((await ctx.data.getSection('TEST-10')).seatsLeft, 4);
});

test('prerequisite check: missing prerequisites give prereq_missing and take no seat', async () => {
  const { ctx } = await createTestContext();

  // Demo student 2390002 has only CSE101/102/104/107; CSE211 needs CSE201 + CSE203.
  const before = (await ctx.data.getSection('CSE211-1')).seatsLeft;
  const res = await submitRegistration(ctx, { studentId: '2390002', sectionId: 'CSE211-1' });
  assert.equal(res.request.status, 'prereq_missing');
  assert.deepEqual(res.request.missingPrereqs, ['CSE201', 'CSE203']);
  assert.equal((await ctx.data.getSection('CSE211-1')).seatsLeft, before);

  // Demo student 2390001 passed CSE303 but not CSE305 -> CSE472 is blocked.
  const cloud = await submitRegistration(ctx, { studentId: '2390001', sectionId: 'CSE472-1' });
  assert.equal(cloud.request.status, 'prereq_missing');
  assert.deepEqual(cloud.request.missingPrereqs, ['CSE305']);

  // A failed course (F) does not satisfy a prerequisite: CSE313 needs CSE309 (failed).
  const compiler = await submitRegistration(ctx, { studentId: '2390001', sectionId: 'CSE313-1' });
  assert.equal(compiler.request.status, 'prereq_missing');

  // ...but CSE305 itself (needs CSE203, passed) is allowed.
  const ok = await submitRegistration(ctx, { studentId: '2390001', sectionId: 'CSE305-1' });
  assert.equal(ok.request.status, 'confirmed');
});

test('processing is idempotent: a request that is no longer queued is skipped', async () => {
  const { ctx, notifier } = await createTestContext();
  await ctx.data.putSection(testSection({ capacity: 3, seatsLeft: 3 }));
  const { request } = await submitRegistration(ctx, { studentId: '2390010', sectionId: 'TEST-10' });
  assert.equal(request.status, 'confirmed');

  const again = await processRequest(ctx, { requestId: request.requestId });
  assert.equal(again.skipped, true);
  assert.equal((await ctx.data.getSection('TEST-10')).seatsLeft, 2);
  assert.equal(notifier.sent.length, 1);
});

test('unknown section is rejected with 404 section_not_found', async () => {
  const { ctx } = await createTestContext();
  await assert.rejects(submitRegistration(ctx, { studentId: '2390001', sectionId: 'CSE999-9' }), (err) => {
    assert.equal(err.status, 404);
    assert.equal(err.code, 'section_not_found');
    return true;
  });
});
