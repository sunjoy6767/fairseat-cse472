// Helpers that combine sections with a student's record.
import { isPassing } from '../lib/grades.js';

/** Set of courseIds the student has passed (grade other than F). */
export function passedCourses(student) {
  return new Set((student?.completedCourses ?? []).filter((c) => isPassing(c.grade)).map((c) => c.courseId));
}

export function missingPrereqs(section, student) {
  const passed = passedCourses(student);
  return (section.prereqs ?? []).filter((p) => !passed.has(p));
}

/** Course catalogue derived from the Sections table (one entry per courseId). */
export function coursesFromSections(sections) {
  const courses = new Map();
  for (const s of sections) {
    if (!courses.has(s.courseId)) {
      courses.set(s.courseId, { courseId: s.courseId, title: s.title, credits: s.credits, prereqs: s.prereqs ?? [] });
    }
  }
  return courses;
}

/** Adds per-student flags to a section for the UI. */
export function annotateSection(section, student, enrolledSectionIds) {
  if (!student) return section;
  const missing = missingPrereqs(section, student);
  return {
    ...section,
    prereqsMet: missing.length === 0,
    missingPrereqs: missing,
    enrolled: enrolledSectionIds.has(section.sectionId),
  };
}

export function matchesQuery(section, q) {
  if (!q) return true;
  const needle = q.toLowerCase().replace(/\s+/g, '');
  const hay = `${section.courseId}${section.sectionId}${section.title}${section.faculty}`.toLowerCase().replace(/\s+/g, '');
  return hay.includes(needle);
}
