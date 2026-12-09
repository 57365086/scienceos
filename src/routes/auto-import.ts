import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import {
  getImportJobDetail,
  getKnowledgeMatch,
  updateImportJob,
  updateKnowledgeMatchStatus,
} from '../repos/import-job.repo.js';
import { processJob } from '../services/import-job.service.js';
import { analyzeContent } from '../services/analysis.service.js';
import { ApiError } from '../services/focus.service.js';
import type { RouteContext } from './courses.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

export function importJobsRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/:id', (req, res) => {
    const detail = getImportJobDetail(ctx.db, req.params.id as string);
    if (!detail) return res.status(404).json({ error: 'job not found' });
    res.json(detail);
  });

  r.post(
    '/:id/retry',
    wrap(ctx, async (req, res) => {
      const detail = getImportJobDetail(ctx.db, req.params.id as string);
      if (!detail) throw new ApiError(404, 'job not found');
      updateImportJob(ctx.db, detail.id, { status: 'PENDING', current_stage: null, error_message: null, progress: 0 });
      await processJob(ctx.db, detail.id);
      res.json(getImportJobDetail(ctx.db, detail.id));
    })
  );

  return r;
}

export function knowledgeMatchesRouter(ctx: RouteContext): Router {
  const r = Router();

  // Accept or reject a matched knowledge item (PART 6: user review).
  r.patch('/:id', (req, res) => {
    const b = req.body ?? {};
    const status = typeof b.status === 'string' ? b.status : '';
    if (!['ACCEPTED', 'REJECTED', 'PENDING_REVIEW'].includes(status)) {
      return res.status(400).json({ error: 'status must be ACCEPTED, REJECTED, or PENDING_REVIEW' });
    }
    const ok = updateKnowledgeMatchStatus(ctx.db, req.params.id as string, status);
    if (!ok) return res.status(404).json({ error: 'match not found' });
    res.json(getKnowledgeMatch(ctx.db, req.params.id as string));
  });

  return r;
}

export function analyzeTextRouter(ctx: RouteContext): Router {
  const r = Router();

  // Analyze arbitrary user-provided text (PART 6: 用户自行提供的文字材料).
  r.post('/', (req, res) => {
    const b = req.body ?? {};
    if (typeof b.text !== 'string' || b.text.trim() === '') {
      return res.status(400).json({ error: 'text is required' });
    }
    const { matches } = analyzeContent(ctx.db, {
      title: b.text,
      description: null,
      pageTitles: [],
      userText: null,
    });
    res.json({
      source: b.text,
      low_confidence: true,
      note: '基于用户提供文本的初步匹配（无字幕/讲义，整体低置信度），仅供人工审核参考。',
      matches: matches.map((m) => ({
        concept: m.concept,
        matched_type: m.matched_type,
        matched_id: m.matched_id,
        matched_name: m.matched_name,
        confidence: m.confidence,
        explanation: m.explanation,
        evidence: m.evidence,
      })),
    });
  });

  return r;
}
