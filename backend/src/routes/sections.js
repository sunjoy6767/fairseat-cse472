import { Router } from 'express';
import { notFound } from '../lib/errors.js';
import { optionalAuth } from '../lib/auth.js';
import { annotateSection, matchesQuery } from '../services/catalog.js';

const router = Router();

async function studentView(req) {
  if (!req.user) return { student: null, enrolledIds: new Set() };
  const [student, enrollments] = await Promise.all([
    req.ctx.data.getStudent(req.user.studentId),
    req.ctx.data.listEnrollmentsByStudent(req.user.studentId),
  ]);
  return { student, enrolledIds: new Set(enrollments.map((e) => e.sectionId)) };
}

// GET /api/sections?q=cse2&available=true
// Public catalogue; with a token each section also gets prereqsMet / enrolled flags.
router.get('/sections', optionalAuth, async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const onlyAvailable = req.query.available === 'true' || req.query.available === '1';
  const [sections, { student, enrolledIds }] = await Promise.all([req.ctx.data.listSections(), studentView(req)]);
  const items = sections
    .filter((s) => matchesQuery(s, q))
    .filter((s) => !onlyAvailable || s.seatsLeft > 0)
    .map((s) => annotateSection(s, student, enrolledIds));
  res.json({ count: items.length, sections: items });
});

// GET /api/sections/:id
router.get('/sections/:id', optionalAuth, async (req, res) => {
  const section = await req.ctx.data.getSection(req.params.id.toUpperCase());
  if (!section) throw notFound(`Section ${req.params.id} does not exist`, 'section_not_found');
  const { student, enrolledIds } = await studentView(req);
  res.json({ section: annotateSection(section, student, enrolledIds) });
});

export default router;
