import type { Database } from '../db/database.js';
import { getCourse, getKnowledgePoint } from '../repos/course.repo.js';
import { createReviewItem, getReviewItem, listDueReviewItems, listReviewItemsByUser, updateReviewItem } from '../repos/review.repo.js';
import { recordLearningEvent } from '../repos/learning.repo.js';
import { parseJson } from '../lib/util.js';
import { recordActivity } from './gamification.service.js';
import { ApiError } from './focus.service.js';
import type { MasteryDimensions, ReviewItem, ReviewItemView, ReviewRating } from '../models/types.js';

const DAY_MS = 86400000;
const MASTERY_KEYS: (keyof MasteryDimensions)[] = [
  'concept_understanding',
  'recall',
  'computation',
  'derivation',
  'application',
  'transfer',
  'retention',
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function defaultMastery(): MasteryDimensions {
  return {
    concept_understanding: 0,
    recall: 0,
    computation: 0,
    derivation: 0,
    application: 0,
    transfer: 0,
    retention: 0,
  };
}

export function overallMastery(m: MasteryDimensions): number {
  const sum = MASTERY_KEYS.reduce((s, k) => s + (m[k] ?? 0), 0);
  return sum / MASTERY_KEYS.length;
}

export function currentRetrievability(item: ReviewItem): number {
  if (!item.last_review || item.stability_days <= 0) return item.retrievability;
  const elapsed = (Date.now() - new Date(item.last_review).getTime()) / DAY_MS;
  return Math.exp(-elapsed / item.stability_days);
}

export function ensureReviewItem(db: Database, userId: string, knowledgePointId: string): ReviewItem {
  const kp = getKnowledgePoint(db, knowledgePointId);
  if (!kp) throw new ApiError(404, `knowledge point ${knowledgePointId} not found`);
  return createReviewItem(db, userId, knowledgePointId, kp.course_id);
}

export function toView(db: Database, item: ReviewItem): ReviewItemView {
  const kp = getKnowledgePoint(db, item.knowledge_point_id);
  const mastery = item.mastery_json ? parseJson<MasteryDimensions>(item.mastery_json, defaultMastery()) : defaultMastery();
  const nowIso = new Date().toISOString();
  return {
    ...item,
    knowledge_point_name: kp?.name ?? item.knowledge_point_id,
    definition: kp?.definition ?? null,
    formula_latex: kp?.formula_latex ?? null,
    mastery: { ...mastery, overall: Math.round(overallMastery(mastery) * 1000) / 1000 },
    current_retrievability: Math.round(currentRetrievability(item) * 1000) / 1000,
    is_due: item.next_review == null || item.next_review <= nowIso,
  };
}

/**
 * FSRS-lite scheduling: exponential forgetting curve R=exp(-t/S) plus rating-based
 * stability/difficulty updates. This is a principled, deterministic SRS; not the full
 * FSRS v5 optimizer (which requires fitting to a review-history dataset).
 */
export function review(db: Database, userId: string, knowledgePointId: string, rating: ReviewRating): ReviewItemView {
  const item = ensureReviewItem(db, userId, knowledgePointId);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const elapsedDays = item.last_review ? Math.max(0, (now - new Date(item.last_review).getTime()) / DAY_MS) : 0;
  const R = item.last_review ? Math.exp(-elapsedDays / Math.max(0.1, item.stability_days)) : 1;

  let difficulty = item.difficulty;
  if (rating === 1) difficulty = clamp(difficulty + 1.5, 1, 10);
  else if (rating === 2) difficulty = clamp(difficulty + 0.5, 1, 10);
  else if (rating === 4) difficulty = clamp(difficulty - 1, 1, 10);

  let stability = item.stability_days;
  if (item.review_count === 0) {
    stability = rating === 1 ? 0.5 : rating === 2 ? 1 : rating === 3 ? 3 : 5;
  } else {
    if (rating === 1) stability = Math.max(0.5, stability * 0.5);
    else if (rating === 2) stability = stability * 1.2;
    else if (rating === 3) stability = stability * (2.0 + 1 / difficulty);
    else stability = stability * 3.0;
  }
  stability = clamp(stability, 0.1, 365);

  const nextReview = new Date(now + stability * DAY_MS).toISOString();

  const mastery = item.mastery_json ? parseJson<MasteryDimensions>(item.mastery_json, defaultMastery()) : defaultMastery();
  mastery.recall = clamp(mastery.recall + (rating - 2.5) * 0.12, 0, 1);
  mastery.retention = clamp(mastery.retention + (rating - 2.5) * 0.08, 0, 1);
  mastery.concept_understanding = clamp(
    mastery.concept_understanding + (rating >= 3 ? 0.08 : rating === 2 ? 0 : -0.05),
    0,
    1
  );

  const history = item.review_history_json ? parseJson<unknown[]>(item.review_history_json, []) : [];
  history.push({
    rating,
    elapsed_days: Math.round(elapsedDays * 100) / 100,
    retrievability_before: Math.round(R * 1000) / 1000,
    stability_before: item.stability_days,
    stability_after: Math.round(stability * 100) / 100,
    at: nowIso,
  });

  updateReviewItem(db, item.id, {
    stability_days: Math.round(stability * 100) / 100,
    difficulty: Math.round(difficulty * 100) / 100,
    retrievability: Math.round(R * 1000) / 1000,
    last_review: nowIso,
    next_review: nextReview,
    review_count: item.review_count + 1,
    review_history_json: JSON.stringify(history),
    mastery_json: JSON.stringify(mastery),
  });

  recordLearningEvent(db, {
    user_id: userId,
    event_type: 'REVIEW_COMPLETED',
    knowledge_point_id: knowledgePointId,
    course_id: item.course_id,
    xp: 1,
  });

  recordActivity(db, userId, {
    xp: 1,
    reason: '完成复习',
    sourceType: 'review',
    sourceId: `${knowledgePointId}:${item.review_count + 1}`,
    subjectId: item.course_id ? getCourse(db, item.course_id)?.subject_id ?? undefined : undefined,
  });

  return toView(db, getReviewItem(db, userId, knowledgePointId)!);
}

export function listDue(db: Database, userId: string): ReviewItemView[] {
  return listDueReviewItems(db, userId).map((i) => toView(db, i));
}

export function listAll(db: Database, userId: string): ReviewItemView[] {
  return listReviewItemsByUser(db, userId).map((i) => toView(db, i));
}

export function setMasteryDimension(
  db: Database,
  userId: string,
  knowledgePointId: string,
  dimension: string,
  value: number
): ReviewItemView {
  if (!MASTERY_KEYS.includes(dimension as keyof MasteryDimensions)) {
    throw new ApiError(400, `invalid mastery dimension: ${dimension}`);
  }
  const item = ensureReviewItem(db, userId, knowledgePointId);
  const mastery = parseJson<Record<string, number>>(item.mastery_json, { ...defaultMastery() });
  mastery[dimension] = clamp(value, 0, 1);
  updateReviewItem(db, item.id, { mastery_json: JSON.stringify(mastery) });
  return toView(db, getReviewItem(db, userId, knowledgePointId)!);
}
