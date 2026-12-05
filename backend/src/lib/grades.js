// IUB-style letter grades and grade points.
export const GRADE_POINTS = Object.freeze({
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  F: 0.0,
});

export const GRADES = Object.keys(GRADE_POINTS);

export const isPassing = (grade) => grade in GRADE_POINTS && grade !== 'F';

const SEASON_ORDER = { Spring: 0, Summer: 1, Autumn: 2 };

/** "Summer 2024" -> sortable number. */
export function semesterKey(semester) {
  const [season, year] = String(semester).split(' ');
  return Number(year) * 3 + (SEASON_ORDER[season] ?? 0);
}

/** CGPA = Σ(points × credits) / Σ(credits) over all graded courses (F included). */
export function computeCgpa(completedCourses) {
  let points = 0;
  let credits = 0;
  for (const c of completedCourses) {
    if (!(c.grade in GRADE_POINTS)) continue;
    points += GRADE_POINTS[c.grade] * c.credits;
    credits += c.credits;
  }
  return credits === 0 ? 0 : Math.round((points / credits) * 100) / 100;
}
