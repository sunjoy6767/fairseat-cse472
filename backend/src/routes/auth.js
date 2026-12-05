import { Router } from 'express';
import { badRequest } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';

export function publicStudent(s) {
  return {
    studentId: s.studentId,
    name: s.name,
    email: s.email,
    program: s.program,
    requiredCredits: s.requiredCredits,
  };
}

const router = Router();

// POST /api/auth/login  { studentId, password } -> { token, student }
router.post('/auth/login', async (req, res) => {
  const { studentId, password } = req.body ?? {};
  if (!studentId || !password) throw badRequest('studentId and password are required', 'missing_credentials');
  const { token, student } = await req.ctx.auth.login(String(studentId).trim(), String(password));
  res.json({ token, tokenType: 'Bearer', student: publicStudent(student) });
});

// GET /api/me
router.get('/me', requireAuth, async (req, res) => {
  const student = await req.ctx.data.getStudent(req.user.studentId);
  if (!student) throw badRequest('Student record not found', 'student_not_found');
  res.json({ student: publicStudent(student) });
});

export default router;
