// Registration flow: the core of FairSeat.
//
//   submitRegistration()  (API)     validate -> create Request(queued) -> enqueue
//   processRequest()      (worker)  idempotent atomic seat assignment -> notify
//
// In inline mode the queue calls processRequest() immediately, so the API can
// return the final status in the same response.

import { randomUUID } from 'node:crypto';
import { badRequest, notFound, forbidden, HttpError } from '../lib/errors.js';
import { missingPrereqs } from './catalog.js';

export const STATUSES = ['queued', 'confirmed', 'full', 'duplicate', 'prereq_missing', 'error'];

const MESSAGES = {
  queued: () => 'You are in the waiting room. Your request is queued and will be processed in order.',
  confirmed: (s) => `Seat confirmed in ${s}.`,
  full: (s) => `Section ${s} is full. No seats were left when your request reached the front of the queue.`,
  duplicate: (s) => `You are already registered in ${s}.`,
  not_found: () => 'This section no longer exists.',
};

export function publicRequest(r) {
  if (!r) return r;
  const { requestId, studentId, sectionId, courseId, status, message, createdAt, updatedAt } = r;
  return { requestId, studentId, sectionId, courseId, status, message, createdAt, updatedAt };
}

/** API side. Returns { httpStatus, request }. */
export async function submitRegistration(ctx, { studentId, sectionId }) {
  const { data, queue } = ctx;
  if (typeof sectionId !== 'string' || !sectionId.trim()) throw badRequest('sectionId is required', 'missing_section_id');
  sectionId = sectionId.trim().toUpperCase();

  const [section, student] = await Promise.all([data.getSection(sectionId), data.getStudent(studentId)]);
  if (!section) throw notFound(`Section ${sectionId} does not exist`, 'section_not_found');
  if (!student) throw notFound('Student record not found', 'student_not_found');

  const now = new Date().toISOString();
  const request = {
    requestId: randomUUID(),
    studentId,
    sectionId,
    courseId: section.courseId,
    createdAt: now,
    updatedAt: now,
  };

  const missing = missingPrereqs(section, student);
  if (missing.length > 0) {
    request.status = 'prereq_missing';
    request.message = `Missing prerequisite${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`;
    request.missingPrereqs = missing;
    await data.createRequest(request);
    return { httpStatus: 200, request: { ...publicRequest(request), missingPrereqs: missing } };
  }

  request.status = 'queued';
  request.message = MESSAGES.queued();
  await data.createRequest(request);

  try {
    await queue.enqueue({ requestId: request.requestId, studentId, sectionId });
  } catch (err) {
    console.error('[register] enqueue failed:', err);
    await data.finalizeRequest(request.requestId, 'error', 'The waiting room is unavailable. Please try again.');
    throw new HttpError(503, 'queue_unavailable', 'The waiting room is temporarily unavailable. Please try again.');
  }

  if (queue.inline) {
    // Already processed synchronously: return the final status now.
    return { httpStatus: 200, request: publicRequest(await data.getRequest(request.requestId)) };
  }
  return { httpStatus: 202, request: publicRequest(request) };
}

/** API side: GET /api/register/:requestId (only the owner may read it). */
export async function getRegistration(ctx, studentId, requestId) {
  const request = await ctx.data.getRequest(requestId);
  if (!request) throw notFound('Registration request not found', 'request_not_found');
  if (request.studentId !== studentId) throw forbidden('This request belongs to another student');
  return publicRequest(request);
}

/**
 * Worker side (or inline). Idempotent: a request that is no longer `queued` is
 * skipped, and re-applying the same request to the same seat is a no-op.
 * Returns { requestId, status, skipped }.
 */
export async function processRequest(ctx, { requestId }) {
  const { data, notifier } = ctx;
  const request = await data.getRequest(requestId);
  if (!request) return { requestId, status: 'missing', skipped: true };
  if (request.status !== 'queued') return { requestId, status: request.status, skipped: true };

  const outcome = await data.enroll({
    studentId: request.studentId,
    sectionId: request.sectionId,
    courseId: request.courseId,
    requestId,
  });

  const status = outcome === 'not_found' ? 'error' : outcome;
  const message = MESSAGES[outcome](request.sectionId);
  const won = await data.finalizeRequest(requestId, status, message);
  if (!won) {
    // Another worker finalized it first (SQS at-least-once delivery).
    const current = await data.getRequest(requestId);
    return { requestId, status: current?.status ?? status, skipped: true };
  }

  if (status === 'confirmed') {
    try {
      const [student, section] = await Promise.all([data.getStudent(request.studentId), data.getSection(request.sectionId)]);
      await notifier.sendConfirmation({ student, section, request: { ...request, status, message } });
    } catch (err) {
      // The seat is already committed; a failed email must not undo or retry it.
      console.error(`[notify] failed for ${requestId}:`, err.message);
    }
  }
  return { requestId, status, skipped: false };
}
