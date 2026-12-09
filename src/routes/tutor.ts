import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import { listAiCalls, totalAiTokens } from '../repos/ai.repo.js';
import { getAiConfig } from '../ai/gateway.js';
import { tutor } from '../services/tutor.service.js';
import { ApiError } from '../services/focus.service.js';
import type { RouteContext } from './courses.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

export function aiStatusRouter(ctx: RouteContext): Router {
  const r = Router();
  r.get('/', (_req, res) => {
    const usage = totalAiTokens(ctx.db);
    res.json({
      config: getAiConfig(),
      usage,
    });
  });
  return r;
}

export function aiCallsRouter(ctx: RouteContext): Router {
  const r = Router();
  r.get('/', (_req, res) => {
    res.json(listAiCalls(ctx.db, 50));
  });
  return r;
}

export function tutorRouter(ctx: RouteContext): Router {
  const r = Router();

  r.post(
    '/',
    wrap(ctx, async (req, res) => {
      const b = req.body ?? {};
      if (typeof b.question !== 'string' || b.question.trim() === '') {
        throw new ApiError(400, 'question is required');
      }
      const result = await tutor(ctx.db, b.question, {
        level: typeof b.level === 'string' ? b.level : undefined,
        course_id: typeof b.course_id === 'string' ? b.course_id : undefined,
      });
      res.json(result);
    })
  );

  return r;
}
