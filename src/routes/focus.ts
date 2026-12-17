import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import { getActiveTask, getFocusTask, listFocusTasksByUser } from '../repos/focus.repo.js';
import { listLearningEventsByUser } from '../repos/learning.repo.js';
import { DEFAULT_USER_ID } from '../repos/user.repo.js';
import { getDashboard } from '../services/dashboard.service.js';
import {
  ApiError,
  abandonTask,
  completeTask,
  createTask,
  interruptTask,
  pauseTask,
  resumeTask,
  startTask,
  toView,
} from '../services/focus.service.js';
import type { RouteContext } from './courses.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

const FOCUS_TASK_TYPES = [
  'READING', 'CONCEPT_LEARNING', 'PROBLEM_SOLVING', 'MATHEMATICAL_PROOF', 'PHYSICAL_DERIVATION',
  'CHEMICAL_MECHANISM', 'EXAMINATION', 'RESEARCH', 'REVIEW', 'SUMMARY',
];

function plannedSeconds(body: Record<string, unknown>): number {
  const v = body.planned_duration_seconds;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < 1) {
    throw new ApiError(400, 'planned_duration_seconds must be a number >= 1');
  }
  return Math.floor(n);
}

export function focusRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get(
    '/',
    wrap(ctx, (_req, res) => {
      res.json(listFocusTasksByUser(ctx.db, DEFAULT_USER_ID));
    })
  );

  // The task the user should resume right now (restart recovery).
  r.get(
    '/active',
    wrap(ctx, (_req, res) => {
      const task = getActiveTask(ctx.db, DEFAULT_USER_ID);
      res.json(task ? toView(task) : null);
    })
  );

  r.post(
    '/',
    wrap(ctx, (req, res) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (typeof b.title !== 'string' || b.title.trim() === '') {
        throw new ApiError(400, 'title is required');
      }
      if (b.task_type !== undefined && (typeof b.task_type !== 'string' || !FOCUS_TASK_TYPES.includes(b.task_type))) {
        throw new ApiError(400, `task_type must be one of ${FOCUS_TASK_TYPES.join(', ')}`);
      }
      for (const field of ['course_id', 'chapter_id', 'knowledge_point_id']) {
        if (b[field] !== undefined && b[field] !== null && typeof b[field] !== 'string') {
          throw new ApiError(400, `${field} must be a string or null`);
        }
      }
      const task = createTask(ctx.db, {
        user_id: DEFAULT_USER_ID,
        course_id: (b.course_id as string | null | undefined) ?? null,
        chapter_id: (b.chapter_id as string | null | undefined) ?? null,
        knowledge_point_id: (b.knowledge_point_id as string | null | undefined) ?? null,
        task_type: b.task_type as never,
        title: b.title,
        planned_duration_seconds: plannedSeconds(b),
      });
      res.status(201).json(task);
    })
  );

  r.get(
    '/:id',
    wrap(ctx, (req, res) => {
      const task = getFocusTask(ctx.db, req.params.id as string);
      if (!task) throw new ApiError(404, 'focus task not found');
      res.json(toView(task));
    })
  );

  r.post('/:id/start', wrap(ctx, (req, res) => res.json(startTask(ctx.db, req.params.id as string))));
  r.post('/:id/pause', wrap(ctx, (req, res) => res.json(pauseTask(ctx.db, req.params.id as string))));
  r.post('/:id/resume', wrap(ctx, (req, res) => res.json(resumeTask(ctx.db, req.params.id as string))));
  r.post(
    '/:id/interrupt',
    wrap(ctx, (req, res) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (b.reason !== undefined && b.reason !== null && typeof b.reason !== 'string') {
        throw new ApiError(400, 'reason must be a string or null');
      }
      res.json(interruptTask(ctx.db, req.params.id as string, typeof b.reason === 'string' ? b.reason : undefined));
    })
  );
  r.post(
    '/:id/complete',
    wrap(ctx, (req, res) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (b.notes !== undefined && b.notes !== null && typeof b.notes !== 'string') {
        throw new ApiError(400, 'notes must be a string or null');
      }
      res.json(completeTask(ctx.db, req.params.id as string, typeof b.notes === 'string' ? b.notes : undefined));
    })
  );
  r.post('/:id/abandon', wrap(ctx, (req, res) => res.json(abandonTask(ctx.db, req.params.id as string))));

  return r;
}

export function dashboardRouter(ctx: RouteContext): Router {
  const r = Router();
  r.get('/', (_req, res) => {
    res.json(getDashboard(ctx.db, DEFAULT_USER_ID));
  });
  return r;
}

export function learningEventsRouter(ctx: RouteContext): Router {
  const r = Router();
  r.get('/', (_req, res) => {
    res.json(listLearningEventsByUser(ctx.db, DEFAULT_USER_ID, 100));
  });
  return r;
}
