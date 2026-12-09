import type { Database } from '../db/database.js';
import { getKnowledgePoint } from '../repos/course.repo.js';
import { listDueReviewItems } from '../repos/review.repo.js';
import { addPlanTask, createLearningPlan, deletePlanForDate, getPlanForDate } from '../repos/planner.repo.js';
import { getLearningPath } from './graph.service.js';
import { currentRetrievability } from './review.service.js';
import type { GeneratePlanInput, LearningPlan, LearningPlanTask } from '../models/types.js';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Candidate {
  task_type: LearningPlanTask['task_type'];
  ref_type: LearningPlanTask['ref_type'];
  ref_id: string | null;
  title: string;
  minutes: number;
  priority: number;
  reason: string | null;
}

/**
 * Generate a rolling daily plan: due reviews first (forgetting risk), then new
 * knowledge in learning-path order. Replaces today's plan so overdue tasks never
 * accumulate unbounded (only due reviews reappear, capped).
 */
export function generatePlan(db: Database, userId: string, input: GeneratePlanInput): LearningPlan {
  const date = todayKey();
  const available = Math.max(0, Math.floor(input.available_minutes ?? 0));

  deletePlanForDate(db, userId, date);
  const plan = createLearningPlan(db, userId, date, available);

  const candidates: Candidate[] = [];

  // 1. Due reviews — highest priority.
  const due = listDueReviewItems(db, userId).slice(0, 20); // cap overdue reviews
  for (const item of due) {
    const kp = getKnowledgePoint(db, item.knowledge_point_id);
    candidates.push({
      task_type: 'REVIEW',
      ref_type: 'knowledge_point',
      ref_id: item.knowledge_point_id,
      title: `复习：${kp?.name ?? item.knowledge_point_id}`,
      minutes: 5,
      priority: 0,
      reason: `遗忘风险（可提取性 ${Math.round(currentRetrievability(item) * 100)}%）`,
    });
  }

  // 2. New knowledge from the learning path of a target course (foundations first).
  if (input.target_course_id) {
    const path = getLearningPath(db, input.target_course_id);
    path.forEach((step, i) => {
      candidates.push({
        task_type: 'LEARN',
        ref_type: 'course',
        ref_id: step.course.id,
        title: `学习：${step.course.name}`,
        minutes: 20,
        priority: 1 + i, // path order: prerequisites before target
        reason: step.depth === 0 ? '学习路径目标' : `先修第 ${step.depth} 层`,
      });
    });
  }

  candidates.sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title, 'zh'));

  let remaining = available;
  let position = 0;
  for (const c of candidates) {
    if (c.minutes > remaining) continue;
    addPlanTask(db, plan.id, {
      task_type: c.task_type,
      ref_type: c.ref_type,
      ref_id: c.ref_id,
      title: c.title,
      estimated_minutes: c.minutes,
      priority: c.priority,
      priority_reason: c.reason,
      position: position++,
    });
    remaining -= c.minutes;
  }

  return getPlanForDate(db, userId, date)!;
}
