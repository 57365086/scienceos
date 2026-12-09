import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import { getActiveTask, getFocusTask, listFocusTasks } from '../repos/focus.repo.js';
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

function plannedSeconds(body: Record<string, unknown>): number {
  const v = body.planned_duration_seconds;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) {
    throw new ApiError(400, 'planned_duration_seconds must be a positive number');
  }
  return Math.floor(n);
}

export function focusRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get(
    '/',
    wrap(ctx, (_req, res) => {
      res.json(listFocusTasks(ctx.db));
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
      const task = createTask(ctx.db, {
        user_id: DEFAULT_USER_ID,
        course_id: typeof b.course_id === 'string' ? b.course_id : null,
        chapter_id: typeof b.chapter_id === 'string' ? b.chapter_id : null,
        knowledge_point_id: typeof b.knowledge_point_id === 'string' ? b.knowledge_point_id : null,
        task_type: typeof b.task_type === 'string' ? (b.task_type as never) : undefined,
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
    wrap(ctx, (req, res) =>
      res.json(
        interruptTask(ctx.db, req.params.id as string, (req.body as Record<string, unknown>)?.reason as string | undefined)
      )
    )
  );
  r.post(
    '/:id/complete',
    wrap(ctx, (req, res) =>
      res.json(completeTask(ctx.db, req.params.id as string, (req.body as Record<string, unknown>)?.notes as string | undefined))
    )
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
