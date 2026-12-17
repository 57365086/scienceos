import type { Database } from '../db/database.js';
import { getCourse, getKnowledgePoint } from '../repos/course.repo.js';
import {
  createFlashcard,
  deleteFlashcard,
  getFlashcard,
  listDueFlashcards,
  listFlashcardsByUser,
  updateFlashcard,
  updateFlashcardSchedule,
} from '../repos/flashcard.repo.js';
import { recordLearningEvent } from '../repos/learning.repo.js';
import { parseJson } from '../lib/util.js';
import { recordActivity } from './gamification.service.js';
import { ApiError } from './focus.service.js';
import type { Flashcard, FlashcardView, ReviewRating } from '../models/types.js';

const DAY_MS = 86400000;
const AGAIN_DELAY_MS = 10 * 60 * 1000;
const MIN_EASE = 1.3;
const MAX_EASE = 3.0;
const MAX_INTERVAL_DAYS = 3650;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function normalizeTags(tags: unknown): string[] | undefined {
  if (tags === undefined) return undefined;
  if (!Array.isArray(tags)) throw new ApiError(400, 'tags must be an array of strings');
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') throw new ApiError(400, 'tags must be an array of strings');
    const t = raw.trim();
    if (t && !out.includes(t)) out.push(t.slice(0, 40));
  }
  return out.slice(0, 20);
}

export function toCardView(db: Database, card: Flashcard, now = new Date()): FlashcardView {
  const kp = card.knowledge_point_id ? getKnowledgePoint(db, card.knowledge_point_id) : undefined;
  return {
    ...card,
    tags: parseJson<string[]>(card.tags_json, []),
    knowledge_point_name: kp?.name ?? null,
    is_due: card.due_at <= now.toISOString(),
  };
}

function resolveCourseId(db: Database, knowledgePointId: string | null | undefined, courseId: string | null | undefined): string | null {
  if (courseId) {
    if (!getCourse(db, courseId)) throw new ApiError(404, `course ${courseId} not found`);
    return courseId;
  }
  if (knowledgePointId) {
    const kp = getKnowledgePoint(db, knowledgePointId);
    if (!kp) throw new ApiError(404, `knowledge point ${knowledgePointId} not found`);
    return kp.course_id;
  }
  return null;
}

export interface CreateCardBody {
  front?: unknown;
  back?: unknown;
  tags?: unknown;
  knowledge_point_id?: unknown;
  course_id?: unknown;
}

export function createCard(db: Database, userId: string, body: CreateCardBody): FlashcardView {
  if (typeof body.front !== 'string' || !body.front.trim()) throw new ApiError(400, 'front is required');
  if (typeof body.back !== 'string' || !body.back.trim()) throw new ApiError(400, 'back is required');
  const kpId = typeof body.knowledge_point_id === 'string' && body.knowledge_point_id.trim() ? body.knowledge_point_id.trim() : null;
  if (body.knowledge_point_id !== undefined && body.knowledge_point_id !== null && typeof body.knowledge_point_id !== 'string') {
    throw new ApiError(400, 'knowledge_point_id must be a string');
  }
  const courseIdRaw = typeof body.course_id === 'string' && body.course_id.trim() ? body.course_id.trim() : null;
  const courseId = resolveCourseId(db, kpId, courseIdRaw);
  const card = createFlashcard(db, userId, {
    front: body.front,
    back: body.back,
    tags: normalizeTags(body.tags),
    knowledge_point_id: kpId,
    course_id: courseId,
  });
  return toCardView(db, card);
}

export function cardFromKnowledgePoint(db: Database, userId: string, kpId: string): FlashcardView {
  const kp = getKnowledgePoint(db, kpId);
  if (!kp) throw new ApiError(404, `knowledge point ${kpId} not found`);
  const parts: string[] = [];
  if (kp.definition) parts.push(kp.definition);
  if (kp.formula_latex) parts.push(`$$${kp.formula_latex}$$`);
  const back = parts.length ? parts.join('\n\n') : kp.name;
  const card = createFlashcard(db, userId, {
    front: kp.name,
    back,
    tags: ['知识点'],
    knowledge_point_id: kp.id,
    course_id: kp.course_id,
  });
  return toCardView(db, card);
}

export function updateCard(db: Database, id: string, body: Record<string, unknown>): FlashcardView {
  const existing = getFlashcard(db, id);
  if (!existing) throw new ApiError(404, 'card not found');
  const patch: {
    front?: string;
    back?: string;
    tags?: string[];
    knowledge_point_id?: string | null;
    course_id?: string | null;
  } = {};
  if (body.front !== undefined) {
    if (typeof body.front !== 'string' || !body.front.trim()) throw new ApiError(400, 'front must be a non-empty string');
    patch.front = body.front;
  }
  if (body.back !== undefined) {
    if (typeof body.back !== 'string' || !body.back.trim()) throw new ApiError(400, 'back must be a non-empty string');
    patch.back = body.back;
  }
  patch.tags = normalizeTags(body.tags);
  if (body.knowledge_point_id !== undefined) {
    if (body.knowledge_point_id !== null && typeof body.knowledge_point_id !== 'string') {
      throw new ApiError(400, 'knowledge_point_id must be a string or null');
    }
    patch.knowledge_point_id = typeof body.knowledge_point_id === 'string' && body.knowledge_point_id.trim() ? body.knowledge_point_id.trim() : null;
  }
  if (body.course_id !== undefined) {
    if (body.course_id !== null && typeof body.course_id !== 'string') {
      throw new ApiError(400, 'course_id must be a string or null');
    }
    patch.course_id = typeof body.course_id === 'string' && body.course_id.trim() ? body.course_id.trim() : null;
  }
  const nextKp = patch.knowledge_point_id !== undefined ? patch.knowledge_point_id : existing.knowledge_point_id;
  const nextCourse = patch.course_id !== undefined ? patch.course_id : existing.course_id;
  if (nextKp && patch.knowledge_point_id !== undefined && !getKnowledgePoint(db, nextKp)) {
    throw new ApiError(404, `knowledge point ${nextKp} not found`);
  }
  if (nextCourse && patch.course_id !== undefined && !getCourse(db, nextCourse)) {
    throw new ApiError(404, `course ${nextCourse} not found`);
  }
  if (patch.knowledge_point_id !== undefined && patch.course_id === undefined && nextKp) {
    patch.course_id = getKnowledgePoint(db, nextKp)?.course_id ?? null;
  }
  const updated = updateFlashcard(db, id, patch);
  return toCardView(db, updated!);
}

export function removeCard(db: Database, id: string): void {
  if (!deleteFlashcard(db, id)) throw new ApiError(404, 'card not found');
}

export function listCards(db: Database, userId: string): FlashcardView[] {
  const now = new Date();
  return listFlashcardsByUser(db, userId).map((c) => toCardView(db, c, now));
}

export function listDueCards(db: Database, userId: string): FlashcardView[] {
  const now = new Date();
  return listDueFlashcards(db, userId, now.toISOString()).map((c) => toCardView(db, c, now));
}

export interface ScheduleResult {
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  due_at: string;
}

/** Classic SM-2 scheduling with Anki-style 1..4 ratings (Again/Hard/Good/Easy). */
export function scheduleSm2(card: Pick<Flashcard, 'ease_factor' | 'interval_days' | 'repetitions' | 'lapses'>, rating: ReviewRating, now: number): ScheduleResult {
  let ease = card.ease_factor;
  let interval = card.interval_days;
  let repetitions = card.repetitions;
  let lapses = card.lapses;
  let dueMs: number;

  if (rating === 1) {
    repetitions = 0;
    lapses += 1;
    interval = 0;
    ease = Math.max(MIN_EASE, ease - 0.2);
    dueMs = now + AGAIN_DELAY_MS;
  } else {
    if (rating === 2) {
      ease = Math.max(MIN_EASE, ease - 0.15);
      interval = repetitions === 0 ? 1 : repetitions === 1 ? 2 : Math.max(1, interval * 1.2);
    } else if (rating === 4) {
      interval = repetitions === 0 ? 3 : repetitions === 1 ? 6 : Math.max(1, interval * ease * 1.3);
      ease = Math.min(MAX_EASE, ease + 0.15);
    } else {
      interval = repetitions === 0 ? 1 : repetitions === 1 ? 3 : Math.max(1, interval * ease);
    }
    repetitions += 1;
    interval = clamp(interval, 1, MAX_INTERVAL_DAYS);
    dueMs = now + interval * DAY_MS;
  }

  return {
    ease_factor: round2(ease),
    interval_days: round2(interval),
    repetitions,
    lapses,
    due_at: new Date(dueMs).toISOString(),
  };
}

export function reviewCard(db: Database, userId: string, id: string, rating: ReviewRating): FlashcardView {
  const card = getFlashcard(db, id);
  if (!card) throw new ApiError(404, 'card not found');
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const next = scheduleSm2(card, rating, nowMs);
  const history = parseJson<unknown[]>(card.review_history_json, []);
  history.push({
    rating,
    at: nowIso,
    interval_before: card.interval_days,
    interval_after: next.interval_days,
    ease_after: next.ease_factor,
    repetitions_after: next.repetitions,
    due_at: next.due_at,
  });
  updateFlashcardSchedule(db, card.id, {
    ...next,
    last_reviewed_at: nowIso,
    review_count: card.review_count + 1,
    review_history_json: JSON.stringify(history),
  });

  let courseId = card.course_id;
  if (!courseId && card.knowledge_point_id) {
    const kp = getKnowledgePoint(db, card.knowledge_point_id);
    courseId = kp?.course_id ?? null;
  }
  recordLearningEvent(db, {
    user_id: userId,
    event_type: 'CARD_REVIEWED',
    knowledge_point_id: card.knowledge_point_id,
    course_id: courseId,
    xp: 1,
  });
  const course = courseId ? getCourse(db, courseId) : undefined;
  recordActivity(db, userId, {
    xp: 1,
    reason: '完成记忆卡片',
    sourceType: 'flashcard',
    sourceId: `${card.id}:${card.review_count + 1}`,
    subjectId: course?.subject_id ?? undefined,
  });

  return toCardView(db, getFlashcard(db, id)!, new Date(nowMs));
}
