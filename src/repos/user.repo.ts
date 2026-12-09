import type { Database } from '../db/database.js';
import { row, run } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { Subject, User } from '../models/types.js';

export const DEFAULT_USER_ID = 'user-default';
export const DEFAULT_USERNAME = 'learner';

export function ensureDefaultUser(db: Database): User {
  let user = getUserById(db, DEFAULT_USER_ID);
  if (!user) {
    const now = nowIso();
    user = {
      id: DEFAULT_USER_ID,
      username: DEFAULT_USERNAME,
      display_name: 'ScienceOS Learner',
      created_at: now,
      updated_at: now,
      version: 1,
    };
    run(
      db,
      `INSERT INTO users (id, username, display_name, created_at, updated_at, version)
       VALUES (?, ?, ?, ?, ?, 1)`,
      user.id,
      user.username,
      user.display_name,
      user.created_at,
      user.updated_at
    );
  }
  return user;
}

export function getUserById(db: Database, id: string): User | undefined {
  return row<User>(db, `SELECT * FROM users WHERE id = ?`, id);
}

const SUBJECT_SEED: Subject[] = [
  { id: 'subj-math', code: 'MATH', name: '数学', name_en: 'Mathematics' },
  { id: 'subj-physics', code: 'PHYSICS', name: '物理', name_en: 'Physics' },
  { id: 'subj-chemistry', code: 'CHEMISTRY', name: '化学', name_en: 'Chemistry' },
];

export function ensureSubjects(db: Database): void {
  for (const s of SUBJECT_SEED) {
    run(
      db,
      `INSERT INTO subjects (id, code, name, name_en) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      s.id,
      s.code,
      s.name,
      s.name_en
    );
  }
}

export function getSubjects(db: Database): Subject[] {
  return (db.prepare(`SELECT * FROM subjects ORDER BY code`).all() as unknown as Subject[]);
}

export function getSubjectById(db: Database, id: string): Subject | undefined {
  return row<Subject>(db, `SELECT * FROM subjects WHERE id = ?`, id);
}

export function getSubjectByCode(db: Database, code: string): Subject | undefined {
  return row<Subject>(db, `SELECT * FROM subjects WHERE code = ?`, code);
}

export function touchUser(db: Database, id: string): void {
  run(db, `UPDATE users SET updated_at = ?, version = version + 1 WHERE id = ?`, nowIso(), id);
}
