import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { generateMockData, getMockPasswordHash, MOCK_PASSWORD, TINY_SECTIONS } from '../src/data/mockData.js';
import { computeCgpa, GRADE_POINTS } from '../src/lib/grades.js';
import { buildProgress } from '../src/services/progress.js';
import { createMemoryData } from '../src/drivers/data/memory.js';

test('mock data is deterministic and has the expected shape', () => {
  const a = generateMockData();
  const b = generateMockData();
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'same seed => identical data');
  assert.equal(a.students.length, 2000);
  assert.equal(a.students[0].studentId, '2390001');
  assert.equal(a.students.at(-1).studentId, '2392000');
  assert.equal(a.sections.length, 80);
  assert.equal(new Set(a.sections.map((s) => s.courseId)).size, 40);
  for (const id of Object.keys(TINY_SECTIONS)) {
    const s = a.sections.find((x) => x.sectionId === id);
    assert.ok(s.capacity >= 1 && s.capacity <= 3, `${id} is tiny`);
  }
});

test('every student shares ONE hash of the mock password', () => {
  const { students } = generateMockData({ studentCount: 50 });
  const hashes = new Set(students.map((s) => s.passwordHash));
  assert.equal(hashes.size, 1);
  assert.equal(bcrypt.compareSync(MOCK_PASSWORD, getMockPasswordHash()), true);
});

test('CGPA uses the IUB grade points (F counts as 0.0)', () => {
  assert.equal(GRADE_POINTS['A-'], 3.7);
  assert.equal(GRADE_POINTS['D+'], 1.3);
  const cgpa = computeCgpa([
    { grade: 'A', credits: 3 }, // 12
    { grade: 'B+', credits: 3 }, // 9.9
    { grade: 'F', credits: 3 }, // 0
    { grade: 'A-', credits: 1 }, // 3.7
  ]);
  assert.equal(cgpa, Math.round((25.6 / 10) * 100) / 100);
});

test('progress for demo student 2390001 shows CSE305 missing for CSE472 and the failed CSE309', async () => {
  const data = createMemoryData();
  const student = await data.getStudent('2390001');
  const progress = buildProgress(student, await data.listSections(), []);
  assert.ok(progress.cgpa > 2 && progress.cgpa <= 4);
  assert.ok(progress.creditsEarned > 0 && progress.creditsEarned < progress.requiredCredits);
  const cloud = progress.prerequisites.find((p) => p.courseId === 'CSE472');
  assert.equal(cloud.eligible, false);
  assert.deepEqual(cloud.prereqs.filter((p) => !p.met).map((p) => p.courseId), ['CSE305']);
  assert.ok(progress.warnings.some((w) => w.type === 'failed_course' && w.courseId === 'CSE309'));
});
