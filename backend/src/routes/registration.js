import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';
import { getRegistration, submitRegistration } from '../services/registration.js';

const router = Router();

// POST /api/register { sectionId }
//   202 { requestId, status: "queued", ... }   (SQS mode: poll GET /api/register/:id)
//   200 { requestId, status: <final>, ... }    (inline mode, or prereq_missing)
router.post('/register', requireAuth, async (req, res) => {
  const { httpStatus, request } = await submitRegistration(req.ctx, {
    studentId: req.user.studentId,
    sectionId: req.body?.sectionId,
  });
  if (httpStatus === 202) res.set('Location', `/api/register/${request.requestId}`);
  res.status(httpStatus).json(request);
});

// GET /api/register/:requestId -> current status (the waiting room polls this)
router.get('/register/:requestId', requireAuth, async (req, res) => {
  res.json(await getRegistration(req.ctx, req.user.studentId, req.params.requestId));
});

export default router;
