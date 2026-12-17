import { Router, type Request, type Response, type NextFunction } from 'express';
import type { RouteContext } from './courses.js';
import { DEFAULT_USER_ID } from '../repos/user.repo.js';
import {
  createNoteFromBody,
  exportNotesMarkdown,
  exportSingleNoteMarkdown,
  getNoteDetail,
  listNotes,
  removeNote,
  updateNoteFromBody,
} from '../services/note.service.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

export function notesRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get(
    '/',
    wrap(ctx, (req, res) => {
      const kpId = typeof req.query.knowledge_point_id === 'string' && req.query.knowledge_point_id.trim()
        ? req.query.knowledge_point_id.trim()
        : undefined;
      res.json(listNotes(ctx.db, DEFAULT_USER_ID, kpId));
    })
  );

  r.get(
    '/export/markdown',
    wrap(ctx, (_req, res) => {
      res.type('text/markdown; charset=utf-8').send(exportNotesMarkdown(ctx.db, DEFAULT_USER_ID));
    })
  );

  r.post(
    '/',
    wrap(ctx, (req, res) => {
      res.status(201).json(createNoteFromBody(ctx.db, DEFAULT_USER_ID, req.body ?? {}));
    })
  );

  r.get(
    '/:id/markdown',
    wrap(ctx, (req, res) => {
      res.type('text/markdown; charset=utf-8').send(exportSingleNoteMarkdown(ctx.db, DEFAULT_USER_ID, req.params.id as string));
    })
  );

  r.get(
    '/:id',
    wrap(ctx, (req, res) => {
      res.json(getNoteDetail(ctx.db, DEFAULT_USER_ID, req.params.id as string));
    })
  );

  r.patch(
    '/:id',
    wrap(ctx, (req, res) => {
      res.json(updateNoteFromBody(ctx.db, DEFAULT_USER_ID, req.params.id as string, req.body ?? {}));
    })
  );

  r.delete(
    '/:id',
    wrap(ctx, (req, res) => {
      removeNote(ctx.db, DEFAULT_USER_ID, req.params.id as string);
      res.status(204).end();
    })
  );

  return r;
}
