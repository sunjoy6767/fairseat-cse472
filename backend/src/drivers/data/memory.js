// In-memory data driver. Mirrors the four DynamoDB tables with Maps.
// Node runs JavaScript on a single thread, so the seat check-and-decrement inside
// enroll() is atomic: there is no `await` between reading seatsLeft and writing it.

import { generateMockData } from '../../data/mockData.js';

const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const enrollmentKey = (studentId, sectionId) => `${studentId}#${sectionId}`;

export function createMemoryData({ seed = true, studentCount } = {}) {
  const students = new Map();
  const sections = new Map();
  const enrollments = new Map(); // "studentId#sectionId" -> enrollment
  const requests = new Map();

  if (seed) {
    const data = generateMockData(studentCount ? { studentCount } : {});
    for (const s of data.students) students.set(s.studentId, s);
    for (const s of data.sections) sections.set(s.sectionId, s);
  }

  return {
    name: 'memory',

    async getStudent(studentId) {
      return clone(students.get(String(studentId)));
    },
    async putStudent(student) {
      students.set(student.studentId, clone(student));
    },

    async listSections() {
      return [...sections.values()].map(clone);
    },
    async getSection(sectionId) {
      return clone(sections.get(sectionId));
    },
    async putSection(section) {
      sections.set(section.sectionId, clone(section));
    },

    async listEnrollmentsByStudent(studentId) {
      return [...enrollments.values()].filter((e) => e.studentId === studentId).map(clone);
    },
    async countEnrollmentsBySection() {
      const counts = {};
      for (const e of enrollments.values()) counts[e.sectionId] = (counts[e.sectionId] ?? 0) + 1;
      return counts;
    },

    /**
     * Atomic seat assignment. Same rules as the DynamoDB transaction:
     *  - enrollment must not already exist (duplicate)  -> 'duplicate'
     *  - seatsLeft must be > 0                          -> 'full'
     * Re-processing the SAME request is idempotent and returns 'confirmed'.
     */
    async enroll({ studentId, sectionId, courseId, requestId }) {
      // --- synchronous critical section (no awaits) ---
      const section = sections.get(sectionId);
      if (!section) return 'not_found';
      const key = enrollmentKey(studentId, sectionId);
      const existing = enrollments.get(key);
      if (existing) return existing.requestId === requestId ? 'confirmed' : 'duplicate';
      if (!(section.seatsLeft > 0)) return 'full';
      section.seatsLeft -= 1;
      enrollments.set(key, { studentId, sectionId, courseId, requestId, createdAt: new Date().toISOString() });
      return 'confirmed';
      // --- end critical section ---
    },

    async createRequest(request) {
      requests.set(request.requestId, clone(request));
    },
    async getRequest(requestId) {
      return clone(requests.get(requestId));
    },
    /** Moves a request out of `queued`. Returns false if it was already finalized (idempotency). */
    async finalizeRequest(requestId, status, message) {
      const r = requests.get(requestId);
      if (!r || r.status !== 'queued') return false;
      r.status = status;
      r.message = message;
      r.updatedAt = new Date().toISOString();
      return true;
    },
    async countRequestsByStatus() {
      const counts = {};
      for (const r of requests.values()) counts[r.status] = (counts[r.status] ?? 0) + 1;
      return counts;
    },
  };
}
