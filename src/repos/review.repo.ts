import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { ReviewItem } from '../models/types.js';

export function getReviewItem(db: Database, userId: string, knowledgePointId: string): ReviewItem | undefined {
  return row<ReviewItem>(
    db,
    `SELECT * FROM review_items WHERE user_id = ? AND knowledge_point_id = ? LIMIT 1`,
    userId,
    knowledgePointId
  );
}

export function getReviewItemById(db: Database, id: string): ReviewItem | undefined {
  return row<ReviewItem>(db, `SELECT * FROM review_items WHERE id = ?`, id);
}

export function createReviewItem(db: Database, userId: string, knowledgePointId: string, courseId: string | null): ReviewItem {
  const existing = getReviewItem(db, userId, knowledgePointId);
  if (existing) return existing;
  const now = nowIso();
  const item: ReviewItem = {
    id: newId(),
    user_id: userId,
    knowledge_point_id: knowledgePointId,
    course_id: courseId,
    stability_days: 1,
    difficulty: 5,
    retrievability: 1,
    last_review: null,
    next_review: null,
    review_count: 0,
    review_history_json: '[]',
    mastery_json: JSON.stringify({
      concept_understanding: 0,
      recall: 0,
      computation: 0,
      derivation: 0,
      application: 0,
      transfer: 0,
      retention: 0,
    }),
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO review_items
      (id, user_id, knowledge_point_id, course_id, stability_days, difficulty, retrievability, last_review,
       next_review, review_count, review_history_json, mastery_json, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    item.id,
    item.user_id,
    item.knowledge_point_id,
    item.course_id,
    item.stability_days,
    item.difficulty,
    item.retrievability,
    item.last_review,
    item.next_review,
    item.review_count,
    item.review_history_json,
    item.mastery_json,
    item.created_at,
    item.updated_at
  );
  return item;
}

export function listReviewItemsByUser(db: Database, userId: string): ReviewItem[] {
  return rows<ReviewItem>(db, `SELECT * FROM review_items WHERE user_id = ? ORDER BY next_review ASC`, userId);
}

export function listDueReviewItems(db: Database, userId: string): ReviewItem[] {
  const now = nowIso();
  return rows<ReviewItem>(
    db,
    `SELECT * FROM review_items WHERE user_id = ? AND (next_review IS NULL OR next_review <= ?) ORDER BY retrievability ASC`,
    userId,
    now
  );
}

export interface ReviewItemPatch {
  stability_days?: number;
  difficulty?: number;
  retrievability?: number;
  last_review?: string | null;
  next_review?: string | null;
  review_count?: number;
  review_history_json?: string;
  mastery_json?: string;
}

export function updateReviewItem(db: Database, id: string, patch: ReviewItemPatch): void {
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  if (patch.stability_days !== undefined) add('stability_days', patch.stability_days);
  if (patch.difficulty !== undefined) add('difficulty', patch.difficulty);
  if (patch.retrievability !== undefined) add('retrievability', patch.retrievability);
  if (patch.last_review !== undefined) add('last_review', patch.last_review);
  if (patch.next_review !== undefined) add('next_review', patch.next_review);
  if (patch.review_count !== undefined) add('review_count', patch.review_count);
  if (patch.review_history_json !== undefined) add('review_history_json', patch.review_history_json);
  if (patch.mastery_json !== undefined) add('mastery_json', patch.mastery_json);
  if (sets.length === 0) return;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE review_items SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
}
