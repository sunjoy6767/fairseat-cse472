// Deterministic mock dataset (NO real IUB data).
// Used by the memory driver at startup and by scripts/seed.js for DynamoDB.
// The seeded RNG guarantees every run / cold start produces identical data.

import bcrypt from 'bcryptjs';
import { createRng } from '../lib/rng.js';
import { isPassing, semesterKey } from '../lib/grades.js';

export const MOCK_PASSWORD = 'fairseat123';
export const FIRST_STUDENT_ID = 2390001;
export const STUDENT_COUNT = 2000;
export const DEMO_STUDENT_IDS = ['2390001', '2390002'];

// A fixed salt makes the hash deterministic too. The password is hashed exactly
// ONCE per process and that single hash is reused for all 2,000 students:
// hashing 2,000 times would make serverless cold starts take minutes.
const FIXED_SALT = '$2b$10$FairSeatCSE472MockSalu';
let passwordHash;
export function getMockPasswordHash() {
  if (!passwordHash) passwordHash = bcrypt.hashSync(MOCK_PASSWORD, FIXED_SALT);
  return passwordHash;
}

// ---------------------------------------------------------------------------
// Course catalogue: 40 IUB-style CSE courses
// ---------------------------------------------------------------------------
export const COURSES = [
  ['CSE101', 'Introduction to Programming', 3, []],
  ['CSE102', 'Programming Lab', 1, []],
  ['CSE104', 'Electrical Circuit Analysis', 3, []],
  ['CSE107', 'Introduction to Computer Systems', 3, []],
  ['CSE201', 'Discrete Mathematics', 3, ['CSE101']],
  ['CSE203', 'Data Structures', 3, ['CSE101']],
  ['CSE204', 'Data Structures Lab', 1, ['CSE101']],
  ['CSE205', 'Object-Oriented Programming', 3, ['CSE101']],
  ['CSE210', 'Digital Logic Design', 3, ['CSE104']],
  ['CSE211', 'Algorithms', 3, ['CSE201', 'CSE203']],
  ['CSE213', 'Electronic Devices and Circuits', 3, ['CSE104']],
  ['CSE214', 'Computer Organization and Architecture', 3, ['CSE210']],
  ['CSE216', 'Numerical Methods', 3, ['CSE101']],
  ['CSE301', 'Database Management Systems', 3, ['CSE203']],
  ['CSE302', 'Database Lab', 1, ['CSE203']],
  ['CSE303', 'Operating Systems', 3, ['CSE203', 'CSE214']],
  ['CSE304', 'Software Engineering', 3, ['CSE205']],
  ['CSE305', 'Computer Networks', 3, ['CSE203']],
  ['CSE307', 'Systems Analysis and Design', 3, ['CSE205']],
  ['CSE309', 'Theory of Computation', 3, ['CSE201']],
  ['CSE310', 'Microprocessors and Interfacing', 3, ['CSE214']],
  ['CSE311', 'Web Application Development', 3, ['CSE205']],
  ['CSE313', 'Compiler Design', 3, ['CSE309']],
  ['CSE315', 'Artificial Intelligence', 3, ['CSE211']],
  ['CSE316', 'Computer Graphics', 3, ['CSE203']],
  ['CSE317', 'Probability and Statistics for Computing', 3, ['CSE201']],
  ['CSE401', 'Machine Learning', 3, ['CSE315', 'CSE317']],
  ['CSE403', 'Distributed Systems', 3, ['CSE303', 'CSE305']],
  ['CSE405', 'Computer Security', 3, ['CSE305']],
  ['CSE407', 'Mobile Application Development', 3, ['CSE311']],
  ['CSE409', 'Data Mining', 3, ['CSE301', 'CSE317']],
  ['CSE410', 'Human-Computer Interaction', 3, ['CSE307']],
  ['CSE413', 'Natural Language Processing', 3, ['CSE401']],
  ['CSE415', 'Computer Vision', 3, ['CSE401']],
  ['CSE420', 'Software Testing and Quality Assurance', 3, ['CSE304']],
  ['CSE425', 'Big Data Analytics', 3, ['CSE409']],
  ['CSE430', 'Blockchain Fundamentals', 3, ['CSE405']],
  ['CSE472', 'Cloud Computing', 3, ['CSE303', 'CSE305']],
  ['CSE490', 'Senior Project I', 3, ['CSE304', 'CSE301']],
  ['CSE491', 'Senior Project II', 3, ['CSE490']],
].map(([courseId, title, credits, prereqs]) => ({ courseId, title, credits, prereqs }));

const COURSE_BY_ID = new Map(COURSES.map((c) => [c.courseId, c]));

// Popular courses get 3 sections (load-test targets); labs/capstones get 1; others 2. Total: 80.
const POPULAR = new Set(['CSE101', 'CSE203', 'CSE211', 'CSE303', 'CSE305', 'CSE315', 'CSE401', 'CSE472']);
const SINGLE = new Set(['CSE102', 'CSE204', 'CSE302', 'CSE413', 'CSE425', 'CSE430', 'CSE490', 'CSE491']);

// Deliberately tiny sections so "section full" is easy to demo.
export const TINY_SECTIONS = {
  'CSE101-3': 2,
  'CSE104-2': 1,
  'CSE107-2': 3,
  'CSE205-2': 2,
  'CSE305-3': 2,
  'CSE311-2': 1,
  'CSE315-3': 3,
  'CSE472-3': 2,
};

// Large section with no prerequisites: the default burst/load-test target.
export const LOADTEST_SECTION = 'CSE101-1';

const FACULTY = [
  'Dr. Arif Hossain', 'Dr. Nusrat Jahan', 'Dr. Kamrul Hasan', 'Dr. Farhana Akter', 'Dr. Mizanur Rahman',
  'Dr. Sharmin Sultana', 'Mr. Tanvir Alam', 'Ms. Rumana Chowdhury', 'Dr. Shafiqul Islam', 'Ms. Tahmina Begum',
  'Mr. Rezaul Karim', 'Dr. Sabrina Haque', 'Mr. Imran Kabir', 'Dr. Laila Ferdous', 'Mr. Habibur Rahman',
];
const DAYS = ['Sun/Tue', 'Mon/Wed', 'Sat/Thu'];
const SLOTS = ['08:00-09:30', '09:40-11:10', '11:20-12:50', '13:00-14:30', '14:40-16:10', '16:20-17:50'];
const BUILDINGS = ['BC', 'AB', 'GPC'];

const FIRST_NAMES = [
  'Ayesha', 'Rahim', 'Nadia', 'Tanvir', 'Farzana', 'Sakib', 'Mehjabin', 'Arif', 'Sumaiya', 'Rafi', 'Tasnim', 'Fahim',
  'Nusrat', 'Imtiaz', 'Lamia', 'Shahriar', 'Raisa', 'Zubair', 'Anika', 'Mahir', 'Sadia', 'Tahmid', 'Ishrat', 'Nafis',
  'Jannat', 'Rakib', 'Afsana', 'Ehsan', 'Maliha', 'Sabbir', 'Tanjila', 'Asif', 'Rubina', 'Mushfiq', 'Priya', 'Arnab',
  'Tisha', 'Junaid', 'Orpita', 'Siam',
];
const LAST_NAMES = [
  'Rahman', 'Hossain', 'Ahmed', 'Islam', 'Chowdhury', 'Khan', 'Haque', 'Karim', 'Sarker', 'Uddin', 'Akter', 'Begum',
  'Alam', 'Siddique', 'Talukder', 'Bhuiyan', 'Mahmud', 'Kabir', 'Roy', 'Das', 'Paul', 'Saha', 'Biswas', 'Majumder',
];

const PROGRAMS = [
  { program: 'BSc in Computer Science & Engineering', requiredCredits: 137 },
  { program: 'BSc in Computer Science', requiredCredits: 130 },
];

// Completed terms run Spring 2023 .. Autumn 2026; registration is for Spring 2027.
export const CURRENT_TERM = 'Spring 2027';
const SEMESTERS = [];
for (let y = 2023; y <= 2026; y++) for (const s of ['Spring', 'Summer', 'Autumn']) SEMESTERS.push(`${s} ${y}`);

function gradeFor(rng, ability) {
  const score = ability * 0.75 + rng.next() * 0.35;
  if (score >= 0.92) return 'A';
  if (score >= 0.86) return 'A-';
  if (score >= 0.8) return 'B+';
  if (score >= 0.74) return 'B';
  if (score >= 0.68) return 'B-';
  if (score >= 0.62) return 'C+';
  if (score >= 0.56) return 'C';
  if (score >= 0.5) return 'C-';
  if (score >= 0.45) return 'D+';
  if (score >= 0.4) return 'D';
  return 'F';
}

const level = (courseId) => Math.floor(Number(courseId.slice(3)) / 100);

function generateHistory(rng) {
  const termCount = rng.int(1, 11);
  const terms = SEMESTERS.slice(SEMESTERS.length - termCount);
  const ability = 0.35 + rng.next() * 0.65;
  const records = new Map(); // courseId -> record (latest attempt wins, IUB-style retake)

  for (const semester of terms) {
    const passed = (id) => records.has(id) && isPassing(records.get(id).grade);
    const eligible = COURSES.filter((c) => !passed(c.courseId) && c.prereqs.every(passed));
    const load = semester.startsWith('Summer') ? rng.int(2, 3) : rng.int(3, 4);
    const chosen = rng
      .shuffle(eligible)
      .sort((a, b) => level(a.courseId) - level(b.courseId))
      .slice(0, load);
    for (const c of chosen) {
      records.set(c.courseId, {
        courseId: c.courseId,
        title: c.title,
        credits: c.credits,
        grade: gradeFor(rng, ability),
        semester,
      });
    }
  }
  return [...records.values()].sort((a, b) => semesterKey(a.semester) - semesterKey(b.semester));
}

function fixedHistory(entries) {
  return entries.map(([courseId, grade, semester]) => {
    const c = COURSE_BY_ID.get(courseId);
    return { courseId, title: c.title, credits: c.credits, grade, semester };
  });
}

// Hand-crafted demo accounts so the README walkthrough is predictable.
const DEMO_OVERRIDES = {
  // Senior student: missing CSE305 (so CSE472 => prereq_missing) and failed CSE309.
  2390001: {
    name: 'Nadia Rahman',
    ...PROGRAMS[0],
    completedCourses: fixedHistory([
      ['CSE101', 'A', 'Spring 2023'], ['CSE102', 'A', 'Spring 2023'], ['CSE104', 'B+', 'Spring 2023'],
      ['CSE107', 'A-', 'Summer 2023'], ['CSE201', 'B', 'Summer 2023'],
      ['CSE203', 'A-', 'Autumn 2023'], ['CSE204', 'A', 'Autumn 2023'], ['CSE205', 'B+', 'Autumn 2023'], ['CSE210', 'B', 'Autumn 2023'],
      ['CSE211', 'B-', 'Spring 2024'], ['CSE213', 'C+', 'Spring 2024'], ['CSE214', 'B', 'Spring 2024'],
      ['CSE216', 'A-', 'Summer 2024'], ['CSE301', 'B+', 'Summer 2024'],
      ['CSE302', 'A', 'Autumn 2024'], ['CSE303', 'B', 'Autumn 2024'], ['CSE304', 'A-', 'Autumn 2024'],
      ['CSE307', 'B+', 'Spring 2025'], ['CSE317', 'B', 'Spring 2025'], ['CSE309', 'F', 'Spring 2025'],
      ['CSE311', 'A', 'Autumn 2025'], ['CSE316', 'B+', 'Autumn 2025'],
      ['CSE315', 'A-', 'Spring 2026'], ['CSE310', 'B-', 'Summer 2026'],
    ]),
  },
  // Second-semester student: most upper courses are still locked.
  2390002: {
    name: 'Tanvir Ahmed',
    ...PROGRAMS[1],
    completedCourses: fixedHistory([
      ['CSE101', 'B+', 'Summer 2026'], ['CSE102', 'A-', 'Summer 2026'],
      ['CSE104', 'C+', 'Autumn 2026'], ['CSE107', 'B', 'Autumn 2026'],
    ]),
  },
};

export function generateSections(seed = 472) {
  const rng = createRng(seed + 1);
  const sections = [];
  for (const course of COURSES) {
    const count = POPULAR.has(course.courseId) ? 3 : SINGLE.has(course.courseId) ? 1 : 2;
    for (let i = 1; i <= count; i++) {
      const sectionId = `${course.courseId}-${i}`;
      let capacity = rng.int(25, 40);
      if (POPULAR.has(course.courseId) && i === 1) capacity = 40;
      if (TINY_SECTIONS[sectionId]) capacity = TINY_SECTIONS[sectionId];
      sections.push({
        sectionId,
        courseId: course.courseId,
        title: course.title,
        credits: course.credits,
        faculty: rng.pick(FACULTY),
        schedule: `${rng.pick(DAYS)} ${rng.pick(SLOTS)}`,
        room: `${rng.pick(BUILDINGS)}${rng.int(2, 9)}0${rng.int(1, 9)}${rng.int(0, 9)}`,
        capacity,
        seatsLeft: capacity,
        prereqs: [...course.prereqs],
      });
    }
  }
  return sections;
}

export function generateStudents(seed = 472, count = STUDENT_COUNT) {
  const rng = createRng(seed);
  const hash = getMockPasswordHash();
  const students = [];
  for (let i = 0; i < count; i++) {
    const studentId = String(FIRST_STUDENT_ID + i);
    const name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    const prog = rng.chance(0.6) ? PROGRAMS[0] : PROGRAMS[1];
    const completedCourses = generateHistory(rng);
    const override = DEMO_OVERRIDES[studentId];
    students.push({
      studentId,
      name: override?.name ?? name,
      email: `${studentId}@students.fairseat.test`,
      passwordHash: hash,
      program: override?.program ?? prog.program,
      requiredCredits: override?.requiredCredits ?? prog.requiredCredits,
      completedCourses: override?.completedCourses ?? completedCourses,
    });
  }
  return students;
}

/** Full dataset: { sections, students }. Enrollments and Requests start empty. */
export function generateMockData({ seed = 472, studentCount = STUDENT_COUNT } = {}) {
  return { sections: generateSections(seed), students: generateStudents(seed, studentCount) };
}
