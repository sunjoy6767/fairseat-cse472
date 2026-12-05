import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';
import { notFound } from '../lib/errors.js';
import { buildProgress } from '../services/progress.js';

const router = Router();

// GET /api/enrollments -> the student's confirmed seats, joined with section details
router.get('/enrollments', requireAuth, async (req, res) => {
  const { data } = req.ctx;
  const enrollments = await data.listEnrollmentsByStudent(req.user.studentId);
  const sections = await Promise.all(enrollments.map((e) => data.getSection(e.sectionId)));
  const items = enrollments
    .map((e, i) => ({ ...e, section: sections[i] ?? null }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const totalCredits = items.reduce((s, e) => s + (e.section?.credits ?? 0), 0);
  res.json({ count: items.length, totalCredits, enrollments: items });
});

// GET /api/progress -> CGPA, credits, history, prerequisite status
router.get('/progress', requireAuth, async (req, res) => {
  const { data } = req.ctx;
  const [student, sections, enrollments] = await Promise.all([
    data.getStudent(req.user.studentId),
    data.listSections(),
    data.listEnrollmentsByStudent(req.user.studentId),
  ]);
  if (!student) throw notFound('Student record not found', 'student_not_found');
  res.json(buildProgress(student, sections, enrollments));
});

export default router;
