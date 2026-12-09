import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { FocusInterruption, FocusSession, FocusTask, FocusTaskStatus, FocusTaskType } from '../models/types.js';

export interface CreateFocusTaskInput {
  user_id: string;
  course_id?: string | null;
  chapter_id?: string | null;
  knowledge_point_id?: string | null;
  task_type?: FocusTaskType;
  title: string;
  planned_duration_seconds: number;
}

export function createFocusTask(db: Database, input: CreateFocusTaskInput): FocusTask {
  const now = nowIso();
  const task: FocusTask = {
    id: newId(),
    user_id: input.user_id,
    course_id: input.course_id ?? null,
    chapter_id: input.chapter_id ?? null,
    knowledge_point_id: input.knowledge_point_id ?? null,
    task_type: input.task_type ?? 'CONCEPT_LEARNING',
    title: input.title.trim(),
    planned_duration_seconds: Math.max(1, Math.floor(input.planned_duration_seconds)),
    actual_duration_seconds: 0,
    status: 'NOT_STARTED',
    started_at: null,
    paused_at: null,
    last_resumed_at: null,
    accumulated_seconds: 0,
    interrupt_count: 0,
    completed_at: null,
    completion_notes: null,
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO focus_tasks
      (id, user_id, course_id, chapter_id, knowledge_point_id, task_type, title,
       planned_duration_seconds, actual_duration_seconds, status, started_at, paused_at,
       last_resumed_at, accumulated_seconds, interrupt_count, completed_at, completion_notes,
       created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    task.id,
    task.user_id,
    task.course_id,
    task.chapter_id,
    task.knowledge_point_id,
    task.task_type,
    task.title,
    task.planned_duration_seconds,
    task.actual_duration_seconds,
    task.status,
    task.started_at,
    task.paused_at,
    task.last_resumed_at,
    task.accumulated_seconds,
    task.interrupt_count,
    task.completed_at,
    task.completion_notes,
    task.created_at,
    task.updated_at,
    task.version
  );
  return task;
}

export function getFocusTask(db: Database, id: string): FocusTask | undefined {
  return row<FocusTask>(db, `SELECT * FROM focus_tasks WHERE id = ?`, id);
}

export function listFocusTasks(db: Database): FocusTask[] {
  return rows<FocusTask>(db, `SELECT * FROM focus_tasks ORDER BY created_at DESC`);
}

export function listFocusTasksByUser(db: Database, userId: string): FocusTask[] {
  return rows<FocusTask>(db, `SELECT * FROM focus_tasks WHERE user_id = ? ORDER BY created_at DESC`, userId);
}

/** The task the user is most recently working on that is not finished. */
export function getActiveTask(db: Database, userId: string): FocusTask | undefined {
  return row<FocusTask>(
    db,
    `SELECT * FROM focus_tasks
     WHERE user_id = ? AND status IN ('IN_PROGRESS','PAUSED','INTERRUPTED')
     ORDER BY updated_at DESC LIMIT 1`,
    userId
  );
}

export function updateFocusTaskState(
  db: Database,
  id: string,
  patch: Partial<Pick<FocusTask, 'status' | 'started_at' | 'paused_at' | 'last_resumed_at' | 'accumulated_seconds' | 'actual_duration_seconds' | 'interrupt_count' | 'completed_at' | 'completion_notes'>>,
  bumpVersion = true
): void {
  const sets: string[] = [];
  const params: SqlInput[] = [];
  for (const [k, v] of Object.entries(patch)) {
    sets.push(`${k} = ?`);
    params.push(v as SqlInput);
  }
  sets.push(`updated_at = ?`);
  params.push(nowIso());
  if (bumpVersion) sets.push(`version = version + 1`);
  params.push(id);
  run(db, `UPDATE focus_tasks SET ${sets.join(', ')} WHERE id = ?`, ...params);
}

export function addFocusSession(
  db: Database,
  taskId: string,
  startedAt: string,
  endedAt: string,
  durationSeconds: number,
  outcome: string
): FocusSession {
  const session: FocusSession = {
    id: newId(),
    task_id: taskId,
    started_at: startedAt,
    ended_at: endedAt,
    duration_seconds: durationSeconds,
    outcome,
  };
  run(
    db,
    `INSERT INTO focus_sessions (id, task_id, started_at, ended_at, duration_seconds, outcome)
     VALUES (?, ?, ?, ?, ?, ?)`,
    session.id,
    session.task_id,
    session.started_at,
    session.ended_at,
    session.duration_seconds,
    session.outcome
  );
  return session;
}

export function addFocusInterruption(
  db: Database,
  taskId: string,
  reason: string | null
): FocusInterruption {
  const it: FocusInterruption = {
    id: newId(),
    task_id: taskId,
    reason: reason ?? null,
    occurred_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO focus_interruptions (id, task_id, reason, occurred_at) VALUES (?, ?, ?, ?)`,
    it.id,
    it.task_id,
    it.reason,
    it.occurred_at
  );
  return it;
}

export function countCompletedTasks(db: Database): number {
  const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM focus_tasks WHERE status = 'COMPLETED'`);
  return r?.n ?? 0;
}

export function sumCompletedDuration(db: Database): number {
  const r = row<{ s: number }>(db, `SELECT COALESCE(SUM(actual_duration_seconds), 0) AS s FROM focus_tasks WHERE status = 'COMPLETED'`);
  return r?.s ?? 0;
}

export type FocusTaskStatusValue = FocusTaskStatus;
