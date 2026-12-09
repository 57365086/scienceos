// Optional seed: create a demo university physics course (used for manual demo).
// Usage: npm run seed
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { openDatabase } from '../db/database.js';
import { ensureDefaultUser, ensureSubjects, getSubjectByCode } from '../repos/user.repo.js';
import { addChapter, addKnowledgePoint, createCourse, listCourses } from '../repos/course.repo.js';
import { seedCurriculum } from '../services/curriculum.service.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = openDatabase(join(__dirname, '..', '..', 'data', 'scienceos.db'));
ensureDefaultUser(db);
ensureSubjects(db);
const seed = seedCurriculum(db);
console.log(`[seed] curriculum: created=${seed.created} skipped=${seed.skipped} unresolved=${seed.unresolved.length}`);

const existing = listCourses(db).find((c) => c.title.includes('大学物理'));
if (!existing) {
  const physics = getSubjectByCode(db, 'PHYSICS');
  const course = createCourse(db, {
    title: '大学物理 · 力学（演示课程）',
    description: 'ScienceOS 端到端演示课程：经典力学基础。',
    subject_id: physics?.id ?? null,
    academic_level: 'UNDERGRAD',
  });
  const ch = addChapter(db, course.id, { title: '第一章 · 质点运动学', position: 1 });
  addKnowledgePoint(db, course.id, {
    chapter_id: ch.id,
    name: '牛顿第二定律',
    name_en: "Newton's Second Law",
    subject_id: physics?.id ?? null,
    academic_level: 'UNDERGRAD',
    difficulty: 3,
    definition: '物体动量随时间的变化率等于作用于物体的合外力。',
    formula_latex: '\\vec{F} = m \\vec{a}',
    variables: { F: '合外力 (N)', m: '质量 (kg)', a: '加速度 (m/s^2)' },
    units: { F: 'N', m: 'kg', a: 'm/s^2' },
    application: '受力分析、抛体运动、圆周运动。',
    expected_minutes: 25,
    review_status: 'PENDING_REVIEW',
  });
  console.log(`[seed] created course: ${course.title}`);
} else {
  console.log(`[seed] demo course already exists: ${existing.title}`);
}
db.close();
