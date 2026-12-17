import { Router, type Request, type Response, type NextFunction } from 'express';
import type { RouteContext } from './courses.js';
import { DEFAULT_USER_ID } from '../repos/user.repo.js';
import {
  cardFromKnowledgePoint,
  createCard,
  listCards,
  listDueCards,
  removeCard,
  reviewCard,
  updateCard,
} from '../services/flashcard.service.js';
import { ApiError } from '../services/focus.service.js';
import type { ReviewRating } from '../models/types.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

function parseRating(v: unknown): ReviewRating {
  if (v === 1 || v === 2 || v === 3 || v === 4) return v;
  if (typeof v === 'string' && /^[1-4]$/.test(v)) return Number(v) as ReviewRating;
  throw new ApiError(400, 'rating must be 1..4');
}

export function cardsRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/', wrap(ctx, (_req, res) => res.json(listCards(ctx.db, DEFAULT_USER_ID))));

  r.get('/due', wrap(ctx, (_req, res) => res.json(listDueCards(ctx.db, DEFAULT_USER_ID))));

  r.post(
    '/',
    wrap(ctx, (req, res) => {
      res.status(201).json(createCard(ctx.db, DEFAULT_USER_ID, req.body ?? {}));
    })
  );

  r.post(
    '/from-kp/:kpId',
    wrap(ctx, (req, res) => {
      res.status(201).json(cardFromKnowledgePoint(ctx.db, DEFAULT_USER_ID, req.params.kpId as string));
    })
  );

  r.patch(
    '/:id',
    wrap(ctx, (req, res) => {
      res.json(updateCard(ctx.db, req.params.id as string, req.body ?? {}));
    })
  );

  r.delete(
    '/:id',
    wrap(ctx, (req, res) => {
      removeCard(ctx.db, req.params.id as string);
      res.status(204).end();
    })
  );

  r.post(
    '/:id/review',
    wrap(ctx, (req, res) => {
      const rating = parseRating((req.body as Record<string, unknown>)?.rating);
      res.json(reviewCard(ctx.db, DEFAULT_USER_ID, req.params.id as string, rating));
    })
  );

  return r;
}
