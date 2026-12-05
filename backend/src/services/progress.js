// Academic progress read model: CGPA, credits, history and prerequisite status.
import { GRADE_POINTS, computeCgpa, isPassing, semesterKey } from '../lib/grades.js';
import { coursesFromSections, passedCourses } from './catalog.js';

export function buildProgress(student, sections, enrollments) {
  const history = [...(student.completedCourses ?? [])]
    .sort((a, b) => semesterKey(a.semester) - semesterKey(b.semester) || a.courseId.localeCompare(b.courseId))
    .map((c) => ({ ...c, gradePoints: GRADE_POINTS[c.grade] ?? null, passed: isPassing(c.grade) }));

  const passed = passedCourses(student);
  const creditsEarned = history.filter((c) => c.passed).reduce((s, c) => s + c.credits, 0);
  const creditsAttempted = history.reduce((s, c) => s + c.credits, 0);
  const required = student.requiredCredits;

  const courses = coursesFromSections(sections);
  const sectionById = new Map(sections.map((s) => [s.sectionId, s]));
  const enrolled = enrollments.map((e) => sectionById.get(e.sectionId)).filter(Boolean);
  const enrolledCredits = enrolled.reduce((s, x) => s + x.credits, 0);

  // Prerequisite status for every course not yet passed.
  const prerequisites = [...courses.values()]
    .filter((c) => !passed.has(c.courseId))
    .map((c) => {
      const prereqs = c.prereqs.map((p) => ({ courseId: p, met: passed.has(p) }));
      return { courseId: c.courseId, title: c.title, credits: c.credits, prereqs, eligible: prereqs.every((p) => p.met) };
    })
    .sort((a, b) => a.courseId.localeCompare(b.courseId));

  const warnings = [];
  for (const c of history.filter((h) => !h.passed)) {
    const blocks = [...courses.values()].filter((x) => x.prereqs.includes(c.courseId)).map((x) => x.courseId);
    warnings.push({
      type: 'failed_course',
      courseId: c.courseId,
      message: `${c.courseId} ${c.title} was failed (${c.semester}). Retake it${blocks.length ? ` — it blocks ${blocks.join(', ')}` : ''}.`,
    });
  }
  for (const s of enrolled) {
    const missing = s.prereqs.filter((p) => !passed.has(p));
    if (missing.length) {
      warnings.push({ type: 'enrolled_without_prereq', courseId: s.courseId, message: `Registered in ${s.sectionId} without ${missing.join(', ')}.` });
    }
  }
  const remaining = Math.max(0, required - creditsEarned);
  if (remaining > 0 && remaining <= 15) {
    warnings.push({ type: 'near_graduation', message: `Only ${remaining} credits left to graduate. Check your capstone requirements.` });
  }

  return {
    student: { studentId: student.studentId, name: student.name, program: student.program },
    cgpa: computeCgpa(history),
    creditsEarned,
    creditsAttempted,
    requiredCredits: required,
    creditsRemaining: remaining,
    percentComplete: Math.min(100, Math.round((creditsEarned / required) * 1000) / 10),
    coursesPassed: passed.size,
    currentEnrollments: enrolled.map((s) => ({ sectionId: s.sectionId, courseId: s.courseId, title: s.title, credits: s.credits })),
    enrolledCredits,
    history,
    prerequisites,
    eligibleCourses: prerequisites.filter((p) => p.eligible).map((p) => p.courseId),
    warnings,
  };
}
