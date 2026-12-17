import type { Database } from '../db/database.js';
import {
  addFocusInterruption,
  addFocusSession,
  createFocusTask,
  getFocusTask,
  updateFocusTaskState,
  type CreateFocusTaskInput,
} from '../repos/focus.repo.js';
import { recordLearningEvent } from '../repos/learning.repo.js';
import { getCourse } from '../repos/course.repo.js';
import { recordActivity } from './gamification.service.js';
import { nowIso } from '../lib/util.js';
import type { FocusTask, FocusTaskView } from '../models/types.js';

/** Elapsed wall-clock seconds since the last (re)start, if currently running. */
export function elapsedSinceResume(task: FocusTask): number {
  if (task.status !== 'IN_PROGRESS' || !task.last_resumed_at) return 0;
  const ms = Date.now() - new Date(task.last_resumed_at).getTime();
  return Math.max(0, Math.floor(ms / 1000));
}

/** Total accumulated focused seconds as of right now. */
export function accumulatedNow(task: FocusTask): number {
  return task.accumulated_seconds + elapsedSinceResume(task);
}

export function remainingSeconds(task: FocusTask): number {
  return Math.max(0, task.planned_duration_seconds - accumulatedNow(task));
}

export function toView(task: FocusTask): FocusTaskView {
  const elapsed = accumulatedNow(task);
  return { ...task, elapsed_seconds: elapsed, remaining_seconds: Math.max(0, task.planned_duration_seconds - elapsed) };
}

function requireTask(db: Database, id: string): FocusTask {
  const task = getFocusTask(db, id);
  if (!task) throw new ApiError(404, `Focus task ${id} not found`);
  return task;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export function startTask(db: Database, id: string): FocusTaskView {
  const task = requireTask(db, id);
  if (task.status !== 'NOT_STARTED') {
    throw new ApiError(409, `Cannot start a ${task.status} task; use resume for paused/interrupted tasks`);
  }
  const now = nowIso();
  updateFocusTaskState(db, id, {
    status: 'IN_PROGRESS',
    started_at: now,
    last_resumed_at: now,
    accumulated_seconds: 0,
    paused_at: null,
  });
  return toView(requireTask(db, id));
}

export function pauseTask(db: Database, id: string): FocusTaskView {
  const task = requireTask(db, id);
  if (task.status !== 'IN_PROGRESS') {
    throw new ApiError(409, `Cannot pause a ${task.status} task`);
  }
  const acc = accumulatedNow(task);
  updateFocusTaskState(db, id, {
    status: 'PAUSED',
    accumulated_seconds: acc,
    paused_at: nowIso(),
    last_resumed_at: null,
  });
  return toView(requireTask(db, id));
}

export function resumeTask(db: Database, id: string): FocusTaskView {
  const task = requireTask(db, id);
  if (task.status !== 'PAUSED' && task.status !== 'INTERRUPTED') {
    throw new ApiError(409, `Cannot resume a ${task.status} task`);
  }
  updateFocusTaskState(db, id, {
    status: 'IN_PROGRESS',
    last_resumed_at: nowIso(),
    paused_at: null,
  });
  return toView(requireTask(db, id));
}

export function interruptTask(db: Database, id: string, reason?: string): FocusTaskView {
  const task = requireTask(db, id);
  if (task.status !== 'IN_PROGRESS') {
    throw new ApiError(409, `Cannot interrupt a ${task.status} task`);
  }
  const acc = accumulatedNow(task);
  addFocusInterruption(db, id, reason ?? null);
  updateFocusTaskState(db, id, {
    status: 'INTERRUPTED',
    accumulated_seconds: acc,
    interrupt_count: task.interrupt_count + 1,
    paused_at: nowIso(),
    last_resumed_at: null,
  });
  return toView(requireTask(db, id));
}

export function completeTask(db: Database, id: string, notes?: string): FocusTaskView {
  const task = requireTask(db, id);
  if (task.status !== 'IN_PROGRESS' && task.status !== 'PAUSED' && task.status !== 'INTERRUPTED') {
    throw new ApiError(409, `Cannot complete a ${task.status} task`);
  }
  const now = nowIso();
  const finalSeconds = accumulatedNow(task);
  updateFocusTaskState(db, id, {
    status: 'COMPLETED',
    actual_duration_seconds: finalSeconds,
    accumulated_seconds: finalSeconds,
    completed_at: now,
    completion_notes: notes ?? null,
    paused_at: null,
    last_resumed_at: null,
  });
  addFocusSession(db, id, task.started_at ?? now, now, finalSeconds, 'COMPLETED');

  // Award XP: 1 XP per focused minute, minimum 1 on completion.
  const xp = Math.max(1, Math.floor(finalSeconds / 60));
  recordLearningEvent(db, {
    user_id: task.user_id,
    event_type: 'FOCUS_COMPLETED',
    course_id: task.course_id,
    chapter_id: task.chapter_id,
    knowledge_point_id: task.knowledge_point_id,
    focus_task_id: task.id,
    duration_seconds: finalSeconds,
    xp,
  });

  // Gamification XP (dedupe by focus task).
  recordActivity(db, task.user_id, {
    xp,
    reason: '有效学习',
    sourceType: 'focus_task',
    sourceId: task.id,
    subjectId: task.course_id ? getCourse(db, task.course_id)?.subject_id ?? undefined : undefined,
  });

  return toView(requireTask(db, id));
}

export function abandonTask(db: Database, id: string): FocusTaskView {
  const task = requireTask(db, id);
  if (task.status === 'COMPLETED' || task.status === 'ABANDONED') {
    throw new ApiError(409, `Cannot abandon a ${task.status} task`);
  }
  const now = nowIso();
  const finalSeconds = accumulatedNow(task);
  updateFocusTaskState(db, id, {
    status: 'ABANDONED',
    actual_duration_seconds: finalSeconds,
    accumulated_seconds: finalSeconds,
    last_resumed_at: null,
    paused_at: null,
    completed_at: null,
  });
  addFocusSession(db, id, task.started_at ?? now, now, finalSeconds, 'ABANDONED');
  return toView(requireTask(db, id));
}

export function createTask(db: Database, input: CreateFocusTaskInput): FocusTaskView {
  const task = createFocusTask(db, input);
  return toView(task);
}
