import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { Flashcard } from '../models/types.js';

export interface CreateFlashcardInput {
  knowledge_point_id?: string | null;
  course_id?: string | null;
  front: string;
  back: string;
  tags?: string[];
}

export interface UpdateFlashcardInput {
  front?: string;
  back?: string;
  tags?: string[];
  knowledge_point_id?: string | null;
  course_id?: string | null;
}

export interface FlashcardPatch {
  ease_factor?: number;
  interval_days?: number;
  repetitions?: number;
  lapses?: number;
  review_count?: number;
  due_at?: string;
  last_reviewed_at?: string | null;
  review_history_json?: string;
}

export function createFlashcard(db: Database, userId: string, input: CreateFlashcardInput): Flashcard {
  const now = nowIso();
  const card: Flashcard = {
    id: newId(),
    user_id: userId,
    knowledge_point_id: input.knowledge_point_id ?? null,
    course_id: input.course_id ?? null,
    front: input.front.trim(),
    back: input.back.trim(),
    tags_json: input.tags?.length ? JSON.stringify(input.tags) : null,
    ease_factor: 2.5,
    interval_days: 0,
    repetitions: 0,
    lapses: 0,
    review_count: 0,
    due_at: now,
    last_reviewed_at: null,
    review_history_json: '[]',
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO flashcards
      (id, user_id, knowledge_point_id, course_id, front, back, tags_json, ease_factor, interval_days,
       repetitions, lapses, review_count, due_at, last_reviewed_at, review_history_json,
       created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    card.id,
    card.user_id,
    card.knowledge_point_id,
    card.course_id,
    card.front,
    card.back,
    card.tags_json,
    card.ease_factor,
    card.interval_days,
    card.repetitions,
    card.lapses,
    card.review_count,
    card.due_at,
    card.last_reviewed_at,
    card.review_history_json,
    card.created_at,
    card.updated_at
  );
  return card;
}

export function getFlashcard(db: Database, id: string): Flashcard | undefined {
  return row<Flashcard>(db, `SELECT * FROM flashcards WHERE id = ?`, id);
}

export function listFlashcardsByUser(db: Database, userId: string): Flashcard[] {
  return rows<Flashcard>(db, `SELECT * FROM flashcards WHERE user_id = ? ORDER BY due_at ASC, created_at ASC`, userId);
}

export function listDueFlashcards(db: Database, userId: string, now = nowIso()): Flashcard[] {
  return rows<Flashcard>(
    db,
    `SELECT * FROM flashcards WHERE user_id = ? AND due_at <= ? ORDER BY due_at ASC, created_at ASC`,
    userId,
    now
  );
}

export function updateFlashcard(db: Database, id: string, input: UpdateFlashcardInput): Flashcard | undefined {
  const existing = getFlashcard(db, id);
  if (!existing) return undefined;
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  if (input.front !== undefined) add('front', input.front.trim());
  if (input.back !== undefined) add('back', input.back.trim());
  if (input.tags !== undefined) add('tags_json', input.tags.length ? JSON.stringify(input.tags) : null);
  if (input.knowledge_point_id !== undefined) add('knowledge_point_id', input.knowledge_point_id);
  if (input.course_id !== undefined) add('course_id', input.course_id);
  if (sets.length === 0) return existing;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE flashcards SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  return getFlashcard(db, id);
}

export function updateFlashcardSchedule(db: Database, id: string, patch: FlashcardPatch): void {
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  if (patch.ease_factor !== undefined) add('ease_factor', patch.ease_factor);
  if (patch.interval_days !== undefined) add('interval_days', patch.interval_days);
  if (patch.repetitions !== undefined) add('repetitions', patch.repetitions);
  if (patch.lapses !== undefined) add('lapses', patch.lapses);
  if (patch.review_count !== undefined) add('review_count', patch.review_count);
  if (patch.due_at !== undefined) add('due_at', patch.due_at);
  if (patch.last_reviewed_at !== undefined) add('last_reviewed_at', patch.last_reviewed_at);
  if (patch.review_history_json !== undefined) add('review_history_json', patch.review_history_json);
  if (sets.length === 0) return;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE flashcards SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
}

export function deleteFlashcard(db: Database, id: string): boolean {
  return run(db, `DELETE FROM flashcards WHERE id = ?`, id).changes > 0;
}
