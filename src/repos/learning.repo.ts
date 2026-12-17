import type { Database } from '../db/database.js';
import { row, rows, run } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { LearningEvent } from '../models/types.js';

export interface RecordLearningEventInput {
  user_id: string;
  event_type: string;
  course_id?: string | null;
  chapter_id?: string | null;
  knowledge_point_id?: string | null;
  focus_task_id?: string | null;
  duration_seconds?: number | null;
  xp?: number;
}

export function recordLearningEvent(db: Database, input: RecordLearningEventInput): LearningEvent {
  const ev: LearningEvent = {
    id: newId(),
    user_id: input.user_id,
    event_type: input.event_type,
    course_id: input.course_id ?? null,
    chapter_id: input.chapter_id ?? null,
    knowledge_point_id: input.knowledge_point_id ?? null,
    focus_task_id: input.focus_task_id ?? null,
    duration_seconds: input.duration_seconds ?? null,
    xp: input.xp ?? 0,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO learning_events
      (id, user_id, event_type, course_id, chapter_id, knowledge_point_id, focus_task_id, duration_seconds, xp, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ev.id,
    ev.user_id,
    ev.event_type,
    ev.course_id,
    ev.chapter_id,
    ev.knowledge_point_id,
    ev.focus_task_id,
    ev.duration_seconds,
    ev.xp,
    ev.created_at
  );
  return ev;
}

export function listLearningEvents(db: Database, limit = 50): LearningEvent[] {
  return rows<LearningEvent>(
    db,
    `SELECT * FROM learning_events ORDER BY created_at DESC LIMIT ?`,
    limit
  );
}

export function listLearningEventsByUser(db: Database, userId: string, limit = 50): LearningEvent[] {
  return rows<LearningEvent>(
    db,
    `SELECT * FROM learning_events WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    userId,
    limit
  );
}

/** Distinct local dates (YYYY-MM-DD) that have at least one learning event, newest first. */
export function listActiveDays(db: Database, userId: string): string[] {
  return rows<{ day: string }>(
    db,
    `SELECT DISTINCT date(created_at, 'localtime') AS day
     FROM learning_events WHERE user_id = ?
     ORDER BY day DESC`,
    userId
  ).map((r) => r.day);
}

export function todayStats(db: Database, userId: string, todayPrefix: string): { focused_seconds: number; completed_tasks: number; xp_earned: number } {
  const r = row<{ focused: number; tasks: number; xp: number }>(
    db,
    `SELECT
       COALESCE(SUM(CASE WHEN duration_seconds IS NOT NULL THEN duration_seconds ELSE 0 END), 0) AS focused,
       COALESCE(SUM(CASE WHEN event_type = 'FOCUS_COMPLETED' THEN 1 ELSE 0 END), 0) AS tasks,
       COALESCE(SUM(xp), 0) AS xp
     FROM learning_events
     WHERE user_id = ? AND date(created_at, 'localtime') = ?`,
    userId,
    todayPrefix
  );
  return {
    focused_seconds: r?.focused ?? 0,
    completed_tasks: r?.tasks ?? 0,
    xp_earned: r?.xp ?? 0,
  };
}

export function countLearningEvents(db: Database, userId: string): number {
  const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM learning_events WHERE user_id = ?`, userId);
  return r?.n ?? 0;
}
