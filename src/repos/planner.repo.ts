import type { Database } from '../db/database.js';
import { row, rows, run } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { LearningPlan, LearningPlanTask } from '../models/types.js';

export function deletePlanForDate(db: Database, userId: string, date: string): void {
  run(db, `DELETE FROM learning_plans WHERE user_id = ? AND plan_date = ?`, userId, date);
}

export function createLearningPlan(db: Database, userId: string, date: string, availableMinutes: number): LearningPlan {
  const now = nowIso();
  const plan: LearningPlan = {
    id: newId(),
    user_id: userId,
    plan_date: date,
    available_minutes: availableMinutes,
    status: 'ACTIVE',
    created_at: now,
    updated_at: now,
    tasks: [],
  };
  run(
    db,
    `INSERT INTO learning_plans (id, user_id, plan_date, available_minutes, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?)`,
    plan.id,
    plan.user_id,
    plan.plan_date,
    plan.available_minutes,
    plan.status,
    plan.created_at,
    plan.updated_at
  );
  return plan;
}

export interface AddTaskInput {
  task_type: LearningPlanTask['task_type'];
  ref_type: LearningPlanTask['ref_type'];
  ref_id: string | null;
  title: string;
  estimated_minutes: number;
  priority: number;
  priority_reason: string | null;
  position: number;
}

export function addPlanTask(db: Database, planId: string, input: AddTaskInput): LearningPlanTask {
  const task: LearningPlanTask = {
    id: newId(),
    plan_id: planId,
    task_type: input.task_type,
    ref_type: input.ref_type,
    ref_id: input.ref_id,
    title: input.title,
    estimated_minutes: input.estimated_minutes,
    priority: input.priority,
    priority_reason: input.priority_reason,
    status: 'PENDING',
    position: input.position,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO learning_plan_tasks (id, plan_id, task_type, ref_type, ref_id, title, estimated_minutes, priority, priority_reason, status, position, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    task.id,
    task.plan_id,
    task.task_type,
    task.ref_type,
    task.ref_id,
    task.title,
    task.estimated_minutes,
    task.priority,
    task.priority_reason,
    task.status,
    task.position,
    task.created_at
  );
  return task;
}

export function getPlanById(db: Database, id: string): LearningPlan | undefined {
  const plan = row<LearningPlan>(db, `SELECT * FROM learning_plans WHERE id = ?`, id);
  if (!plan) return undefined;
  const tasks = rows<LearningPlanTask>(
    db,
    `SELECT * FROM learning_plan_tasks WHERE plan_id = ? ORDER BY position ASC`,
    id
  );
  return { ...plan, tasks };
}

export function getPlanForDate(db: Database, userId: string, date: string): LearningPlan | undefined {
  const plan = row<LearningPlan>(
    db,
    `SELECT * FROM learning_plans WHERE user_id = ? AND plan_date = ? ORDER BY created_at DESC LIMIT 1`,
    userId,
    date
  );
  if (!plan) return undefined;
  const tasks = rows<LearningPlanTask>(
    db,
    `SELECT * FROM learning_plan_tasks WHERE plan_id = ? ORDER BY position ASC`,
    plan.id
  );
  return { ...plan, tasks };
}

export function getPlanTask(db: Database, id: string): LearningPlanTask | undefined {
  return row<LearningPlanTask>(db, `SELECT * FROM learning_plan_tasks WHERE id = ?`, id);
}

export function updatePlanTaskStatus(db: Database, id: string, status: LearningPlanTask['status']): boolean {
  const r = run(db, `UPDATE learning_plan_tasks SET status = ? WHERE id = ?`, status, id);
  return r.changes > 0;
}
