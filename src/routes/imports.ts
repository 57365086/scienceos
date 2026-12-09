import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import {
  deleteExternalCourse,
  getExternalCourseDetail,
  listExternalCourses,
} from '../repos/external.repo.js';
import { getProvider, listProviders } from '../providers/registry.js';
import { importExternalCourse } from '../services/import.service.js';
import { listJobsByExternalCourse, getImportJobDetail } from '../repos/import-job.repo.js';
import { processJob, startImportJob } from '../services/import-job.service.js';
import { ApiError } from '../services/focus.service.js';
import type { RouteContext } from './courses.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

export function providersRouter(): Router {
  const r = Router();
  r.get('/', (_req, res) => res.json(listProviders()));
  return r;
}

export function importsRouter(ctx: RouteContext): Router {
  const r = Router();

  r.post(
    '/',
    wrap(ctx, async (req, res) => {
      const b = req.body ?? {};
      if (typeof b.url !== 'string' || b.url.trim() === '') {
        throw new ApiError(400, 'url is required');
      }
      const result = await importExternalCourse(ctx.db, b.url);
      res.status(result.isNew ? 201 : 200).json(result);
    })
  );

  r.get('/', (_req, res) => {
    res.json(listExternalCourses(ctx.db));
  });

  r.get('/:id', (req, res) => {
    const detail = getExternalCourseDetail(ctx.db, req.params.id as string);
    if (!detail) return res.status(404).json({ error: 'external course not found' });
    res.json(detail);
  });

  // Official embedded player URL(s) + legal fallback.
  r.get('/:id/player', (req, res) => {
    const detail = getExternalCourseDetail(ctx.db, req.params.id as string);
    if (!detail) return res.status(404).json({ error: 'external course not found' });
    const provider = getProvider(detail.provider);
    const fallback_url = `https://www.bilibili.com/video/${detail.external_id}`;
    const embed_urls = detail.videos.map((v) => ({
      page: v.page,
      title: v.title,
      url: provider ? provider.buildEmbedUrl(detail.external_id, v.page) : null,
    }));
    const page = typeof req.query.page === 'string' ? Math.max(1, parseInt(req.query.page, 10) || 1) : 1;
    res.json({
      embed_allowed: detail.embed_allowed === 1,
      default_url: provider ? provider.buildEmbedUrl(detail.external_id, page) : null,
      fallback_url,
      embed_urls,
    });
  });

  r.delete('/:id', (req, res) => {
    const ok = deleteExternalCourse(ctx.db, req.params.id as string);
    if (!ok) return res.status(404).json({ error: 'external course not found' });
    res.status(204).end();
  });

  // Auto course intelligence (Phase 6): analyze an imported course.
  r.post(
    '/:id/analyze',
    wrap(ctx, async (req, res) => {
      if (!getExternalCourseDetail(ctx.db, req.params.id as string)) {
        throw new ApiError(404, 'external course not found');
      }
      const job = startImportJob(ctx.db, req.params.id as string);
      await processJob(ctx.db, job.id);
      res.status(201).json(getImportJobDetail(ctx.db, job.id));
    })
  );

  r.get('/:id/jobs', (req, res) => {
    res.json(listJobsByExternalCourse(ctx.db, req.params.id as string));
  });

  return r;
}
