import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import { DEFAULT_USER_ID } from '../repos/user.repo.js';
import { ensureReviewItem, listAll, listDue, review, setMasteryDimension } from '../services/review.service.js';
import { generatePlan } from '../services/planner.service.js';
import { getPlanForDate, getPlanTask, updatePlanTaskStatus } from '../repos/planner.repo.js';
import { recordLearningEvent } from '../repos/learning.repo.js';
import { getCourse } from '../repos/course.repo.js';
import { recordActivity } from '../services/gamification.service.js';
import { ApiError } from '../services/focus.service.js';
import type { ReviewRating } from '../models/types.js';
import type { RouteContext } from './courses.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

function parseRating(v: unknown): ReviewRating {
  const n = Number(v);
  if (n !== 1 && n !== 2 && n !== 3 && n !== 4) throw new ApiError(400, 'rating must be 1..4');
  return n as ReviewRating;
}

export function reviewsRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/', (_req, res) => res.json(listAll(ctx.db, DEFAULT_USER_ID)));

  r.get('/due', (_req, res) => res.json(listDue(ctx.db, DEFAULT_USER_ID)));

  r.post('/', (req, res) => {
    const b = req.body ?? {};
    if (typeof b.knowledge_point_id !== 'string') throw new ApiError(400, 'knowledge_point_id is required');
    res.status(201).json(ensureReviewItem(ctx.db, DEFAULT_USER_ID, b.knowledge_point_id));
  });

  r.post('/:kpId/review', (req, res) => {
    const rating = parseRating((req.body as Record<string, unknown>)?.rating);
    res.json(review(ctx.db, DEFAULT_USER_ID, req.params.kpId as string, rating));
  });

  return r;
}

export function masteryRouter(ctx: RouteContext): Router {
  const r = Router();

  r.patch('/:kpId', (req, res) => {
    const b = req.body ?? {};
    if (typeof b.dimension !== 'string' || typeof b.value !== 'number') {
      throw new ApiError(400, 'dimension (string) and value (0..1) are required');
    }
    res.json(setMasteryDimension(ctx.db, DEFAULT_USER_ID, req.params.kpId as string, b.dimension, b.value));
  });

  return r;
}

export function plannerRouter(ctx: RouteContext): Router {
  const r = Router();

  r.post(
    '/generate',
    wrap(ctx, (req, res) => {
      const b = req.body ?? {};
      const available_minutes = Number(b.available_minutes);
      if (!Number.isFinite(available_minutes) || available_minutes < 0) {
        throw new ApiError(400, 'available_minutes must be a non-negative number');
      }
      const plan = generatePlan(ctx.db, DEFAULT_USER_ID, {
        available_minutes,
        target_course_id: typeof b.target_course_id === 'string' ? b.target_course_id : undefined,
      });
      res.json(plan);
    })
  );

  r.get('/today', (_req, res) => {
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    res.json(getPlanForDate(ctx.db, DEFAULT_USER_ID, date) ?? { tasks: [], available_minutes: 0, plan_date: date });
  });

  r.post('/tasks/:id/complete', (req, res) => {
    const task = getPlanTask(ctx.db, req.params.id as string);
    if (!task) return res.status(404).json({ error: 'task not found' });
    updatePlanTaskStatus(ctx.db, task.id, 'DONE');
    if (task.ref_type === 'knowledge_point' && task.ref_id) {
      recordLearningEvent(ctx.db, {
        user_id: DEFAULT_USER_ID,
        event_type: 'PLAN_TASK_COMPLETED',
        knowledge_point_id: task.ref_id,
        xp: 2,
      });
    } else if (task.ref_type === 'course' && task.ref_id) {
      recordLearningEvent(ctx.db, {
        user_id: DEFAULT_USER_ID,
        event_type: 'PLAN_TASK_COMPLETED',
        course_id: task.ref_id,
        xp: 2,
      });
      recordActivity(ctx.db, DEFAULT_USER_ID, {
        xp: 2,
        reason: '完成计划任务',
        sourceType: 'plan_task',
        sourceId: task.id,
        subjectId: getCourse(ctx.db, task.ref_id)?.subject_id ?? undefined,
      });
    }
    res.json(getPlanTask(ctx.db, task.id));
  });

  return r;
}
