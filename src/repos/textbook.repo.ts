import type { Database } from '../db/database.js';
import { row, rows, run } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import { TEXTBOOKS } from '../data/textbooks.js';
import type { Textbook, TextbookAccessType } from '../models/types.js';

export interface CreateTextbookInput {
  title: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  official_url: string | null;
  license: string | null;
  access_type: TextbookAccessType;
  subject_code: string | null;
  course_title: string | null;
}

export function createTextbook(db: Database, input: CreateTextbookInput): Textbook {
  const now = nowIso();
  const textbook: Textbook = {
    id: newId(),
    title: input.title,
    author: input.author,
    publisher: input.publisher,
    isbn: input.isbn,
    official_url: input.official_url,
    license: input.license,
    access_type: input.access_type,
    subject_code: input.subject_code,
    course_title: input.course_title,
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO textbooks (id, title, author, publisher, isbn, official_url, license, access_type, subject_code, course_title, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    textbook.id, textbook.title, textbook.author, textbook.publisher, textbook.isbn,
    textbook.official_url, textbook.license, textbook.access_type, textbook.subject_code,
    textbook.course_title, textbook.created_at, textbook.updated_at
  );
  return textbook;
}

export function listTextbooks(db: Database, filters: { subject_code?: string; course_title?: string } = {}): Textbook[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.subject_code) { where.push('subject_code = ?'); params.push(filters.subject_code); }
  if (filters.course_title) { where.push('course_title = ?'); params.push(filters.course_title); }
  const sql = `SELECT * FROM textbooks ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY subject_code, title`;
  return rows<Textbook>(db, sql, ...(params as never[]));
}

export function getTextbooksForCourse(db: Database, courseTitle: string): Textbook[] {
  return rows<Textbook>(db, `SELECT * FROM textbooks WHERE course_title = ? ORDER BY title`, courseTitle);
}

function findByTitleAndCourse(db: Database, title: string, courseTitle: string): Textbook | undefined {
  return row<Textbook>(
    db,
    `SELECT * FROM textbooks WHERE title = ? AND course_title = ? LIMIT 1`,
    title,
    courseTitle
  );
}

/** 幂等写入合法开放教材清单（每条教材按课程展开为多行映射）。 */
export function seedTextbooks(db: Database): { created: number; skipped: number } {
  let created = 0;
  let skipped = 0;
  for (const t of TEXTBOOKS) {
    for (const courseTitle of t.course_titles) {
      if (findByTitleAndCourse(db, t.title, courseTitle)) {
        skipped++;
        continue;
      }
      createTextbook(db, {
        title: t.title,
        author: t.author,
        publisher: t.publisher,
        isbn: t.isbn,
        official_url: t.official_url,
        license: t.license,
        access_type: t.access_type,
        subject_code: t.subject_code,
        course_title: courseTitle,
      });
      created++;
    }
  }
  return { created, skipped };
}

export function countTextbooks(db: Database): number {
  const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM textbooks`);
  return r?.n ?? 0;
}
