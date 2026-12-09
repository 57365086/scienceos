import type { Database } from '../db/database.js';
import { row, rows } from '../db/database.js';
import { createCourse, updateCourse } from '../repos/course.repo.js';
import { getSubjectByCode } from '../repos/user.repo.js';
import { CURRICULUM } from '../data/curriculum.js';
import type { Course } from '../models/types.js';

export interface SeedReport {
  created: number;
  skipped: number;
  unresolved: string[];
}

function findCurriculumCourse(db: Database, subjectId: string, title: string): Course | undefined {
  return row<Course>(
    db,
    `SELECT * FROM courses WHERE subject_id = ? AND title = ? AND kind = 'CURRICULUM' LIMIT 1`,
    subjectId,
    title
  );
}

/**
 * Idempotently seed the math/physics/chemistry curriculum catalog.
 * Creates courses (kind=CURRICULUM) and wires prerequisites (course-id JSON).
 * Returns a report so tests can assert zero unresolved prerequisite names.
 */
export function seedCurriculum(db: Database): SeedReport {
  const nameToId = new Map<string, string>();
  const seen = new Set<string>();
  let created = 0;
  let skipped = 0;

  // Pass 1: create all courses.
  for (const subjectDef of CURRICULUM) {
    const subject = getSubjectByCode(db, subjectDef.code);
    if (!subject) continue;
    for (const cat of subjectDef.categories) {
      for (const courseDef of cat.courses) {
        if (seen.has(courseDef.name)) continue;
        seen.add(courseDef.name);
        const existing = findCurriculumCourse(db, subject.id, courseDef.name);
        if (existing) {
          nameToId.set(courseDef.name, existing.id);
          skipped++;
          continue;
        }
        const course = createCourse(db, {
          title: courseDef.name,
          description: courseDef.en ?? null,
          subject_id: subject.id,
          academic_level: cat.level,
          category: cat.name,
          kind: 'CURRICULUM',
          review_status: 'DRAFT',
        });
        nameToId.set(courseDef.name, course.id);
        created++;
      }
    }
  }

  // Pass 2: wire prerequisites.
  const unresolved: string[] = [];
  for (const subjectDef of CURRICULUM) {
    const subject = getSubjectByCode(db, subjectDef.code);
    if (!subject) continue;
    for (const cat of subjectDef.categories) {
      for (const courseDef of cat.courses) {
        if (!courseDef.prerequisites?.length) continue;
        const ids: string[] = [];
        for (const p of courseDef.prerequisites) {
          const pid = nameToId.get(p);
          if (pid) ids.push(pid);
          else unresolved.push(`${courseDef.name} -> ${p}`);
        }
        const course = findCurriculumCourse(db, subject.id, courseDef.name);
        if (course && ids.length) {
          updateCourse(db, course.id, { prerequisites: ids });
        }
      }
    }
  }

  return { created, skipped, unresolved };
}

export function curriculumCourseCount(db: Database): number {
  const r = row<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM courses WHERE kind = 'CURRICULUM'`
  );
  return r?.n ?? 0;
}

export function listCurriculumCourseIds(db: Database): string[] {
  return rows<{ id: string }>(db, `SELECT id FROM courses WHERE kind = 'CURRICULUM'`).map((r) => r.id);
}
