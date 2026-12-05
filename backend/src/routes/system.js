import { Router } from 'express';
import os from 'node:os';

const router = Router();
const bootedAt = Date.now();

function modes(config) {
  return { data: config.dataDriver, queue: config.queueDriver, auth: config.authMode, notify: config.notifyMode };
}

function platform(config) {
  if (config.onVercel) return 'vercel';
  if (process.env.FAIRSEAT_PLATFORM) return process.env.FAIRSEAT_PLATFORM; // e.g. "docker", "aws-ec2"
  return 'local';
}

// GET /api/health -> liveness + driver modes + uptime
router.get('/health', async (req, res) => {
  const { config } = req.ctx;
  res.json({
    status: 'ok',
    service: 'fairseat-api',
    modes: modes(config),
    platform: platform(config),
    uptimeSeconds: Math.round((Date.now() - bootedAt) / 1000),
    instance: os.hostname(),
    node: process.version,
    time: new Date().toISOString(),
  });
});

// GET /api/stats -> per-section seats + the headline "overbook count"
router.get('/stats', async (req, res) => {
  const { data, queue, config } = req.ctx;
  const [sections, counts, requests, queueInfo] = await Promise.all([
    data.listSections(),
    data.countEnrollmentsBySection(),
    data.countRequestsByStatus(),
    queue.info().catch((err) => ({ driver: queue.name, error: err.message })),
  ]);

  const rows = sections.map((s) => {
    const enrolled = counts[s.sectionId] ?? 0;
    const overbookedBy = Math.max(0, enrolled - s.capacity, -s.seatsLeft);
    return {
      sectionId: s.sectionId,
      courseId: s.courseId,
      title: s.title,
      capacity: s.capacity,
      seatsLeft: s.seatsLeft,
      enrolled,
      overbooked: overbookedBy > 0,
      // Seats + enrollments must always add up to capacity.
      consistent: enrolled + s.seatsLeft === s.capacity,
    };
  });

  const totals = rows.reduce(
    (t, r) => ({
      capacity: t.capacity + r.capacity,
      enrolled: t.enrolled + r.enrolled,
      seatsLeft: t.seatsLeft + r.seatsLeft,
      fullSections: t.fullSections + (r.seatsLeft <= 0 ? 1 : 0),
    }),
    { capacity: 0, enrolled: 0, seatsLeft: 0, fullSections: 0 },
  );
  const overbookCount = rows.reduce((n, r) => n + Math.max(0, r.enrolled - r.capacity, -r.seatsLeft), 0);

  res.json({
    generatedAt: new Date().toISOString(),
    modes: modes(config),
    overbookCount,
    overbookedSections: rows.filter((r) => r.overbooked).map((r) => r.sectionId),
    inconsistentSections: rows.filter((r) => !r.consistent).map((r) => r.sectionId),
    totals: { sections: rows.length, ...totals },
    requests: { total: Object.values(requests).reduce((a, b) => a + b, 0), byStatus: requests },
    queue: queueInfo,
    sections: rows,
  });
});

export default router;
