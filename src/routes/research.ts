import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import { DEFAULT_USER_ID } from '../repos/user.repo.js';
import {
  createPaper,
  createProject,
  createRecord,
  deletePaper,
  deleteProject,
  deleteRecord,
  getPaper,
  getProject,
  getRecord,
  listProjects,
  updatePaper,
  updateProject,
  updateRecord,
} from '../repos/research.repo.js';
import { generateBibtex, generateBibtexLibrary, getProjectDetail } from '../services/research.service.js';
import { lookupOpenAlexByDoi } from '../services/openalex.service.js';
import { ApiError } from '../services/focus.service.js';
import type { RouteContext } from './courses.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

function optString(v: unknown): string | null | undefined {
  return typeof v === 'string' ? v : v === null ? null : undefined;
}

function optNumber(v: unknown): number | null | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v === null) return null;
  return undefined;
}

function optStringArray(v: unknown): string[] | undefined {
  return Array.isArray(v) ? (v.filter((x) => typeof x === 'string') as string[]) : undefined;
}

export function researchRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/projects', (_req, res) => res.json(listProjects(ctx.db, DEFAULT_USER_ID)));

  r.get(
    '/biblio',
    wrap(ctx, (_req, res) => {
      res.json(generateBibtexLibrary(ctx.db, DEFAULT_USER_ID));
    })
  );

  r.get(
    '/openalex',
    wrap(ctx, async (req, res) => {
      const doi = typeof req.query.doi === 'string' ? req.query.doi : '';
      res.json(await lookupOpenAlexByDoi(doi));
    })
  );

  r.post('/projects', (req, res) => {
    const b = req.body ?? {};
    if (typeof b.title !== 'string' || !b.title.trim()) throw new ApiError(400, 'title is required');
    const project = createProject(ctx.db, DEFAULT_USER_ID, {
      title: b.title,
      description: optString(b.description) ?? null,
      research_question: optString(b.research_question) ?? null,
      hypothesis: optString(b.hypothesis) ?? null,
      method: optString(b.method) ?? null,
      results: optString(b.results) ?? null,
      conclusion: optString(b.conclusion) ?? null,
      subject_ids: optStringArray(b.subject_ids),
      knowledge_point_ids: optStringArray(b.knowledge_point_ids),
    });
    res.status(201).json(getProjectDetail(ctx.db, project.id));
  });

  r.get('/projects/:id', (req, res) => {
    const detail = getProjectDetail(ctx.db, req.params.id as string);
    if (!detail) return res.status(404).json({ error: 'project not found' });
    res.json(detail);
  });

  r.patch('/projects/:id', (req, res) => {
    const b = req.body ?? {};
    const updated = updateProject(ctx.db, req.params.id as string, {
      title: typeof b.title === 'string' ? b.title : undefined,
      description: b.description !== undefined ? optString(b.description) : undefined,
      research_question: b.research_question !== undefined ? optString(b.research_question) : undefined,
      hypothesis: b.hypothesis !== undefined ? optString(b.hypothesis) : undefined,
      method: b.method !== undefined ? optString(b.method) : undefined,
      results: b.results !== undefined ? optString(b.results) : undefined,
      conclusion: b.conclusion !== undefined ? optString(b.conclusion) : undefined,
      status: typeof b.status === 'string' ? b.status : undefined,
      progress: typeof b.progress === 'number' ? b.progress : undefined,
      subject_ids: b.subject_ids !== undefined ? (optStringArray(b.subject_ids) ?? []) : undefined,
      knowledge_point_ids: b.knowledge_point_ids !== undefined ? (optStringArray(b.knowledge_point_ids) ?? []) : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'project not found' });
    res.json(getProjectDetail(ctx.db, updated.id));
  });

  r.delete('/projects/:id', (req, res) => {
    const ok = deleteProject(ctx.db, req.params.id as string);
    if (!ok) return res.status(404).json({ error: 'project not found' });
    res.status(204).end();
  });

  r.post('/projects/:id/papers', (req, res) => {
    if (!getProject(ctx.db, req.params.id as string)) return res.status(404).json({ error: 'project not found' });
    const b = req.body ?? {};
    if (typeof b.title !== 'string' || !b.title.trim()) throw new ApiError(400, 'title is required');
    const paper = createPaper(ctx.db, DEFAULT_USER_ID, {
      project_id: req.params.id as string,
      title: b.title,
      authors: optString(b.authors) ?? null,
      year: optNumber(b.year) ?? null,
      journal: optString(b.journal) ?? null,
      doi: optString(b.doi) ?? null,
      url: optString(b.url) ?? null,
      abstract: optString(b.abstract) ?? null,
      reading_status: typeof b.reading_status === 'string' ? b.reading_status : undefined,
      tags: optStringArray(b.tags),
    });
    res.status(201).json(paper);
  });

  r.post(
    '/projects/:id/papers/openalex',
    wrap(ctx, async (req, res) => {
      const projectId = req.params.id as string;
      if (!getProject(ctx.db, projectId)) return res.status(404).json({ error: 'project not found' });
      const b = req.body ?? {};
      const meta = await lookupOpenAlexByDoi(b.doi);
      const paper = createPaper(ctx.db, DEFAULT_USER_ID, {
        project_id: projectId,
        title: meta.title,
        authors: meta.authors,
        year: meta.year,
        journal: meta.journal,
        doi: meta.doi,
        url: meta.url,
        abstract: meta.abstract,
        reading_status: typeof b.reading_status === 'string' ? b.reading_status : undefined,
        tags: optStringArray(b.tags),
      });
      res.status(201).json(paper);
    })
  );

  r.post('/projects/:id/records', (req, res) => {
    if (!getProject(ctx.db, req.params.id as string)) return res.status(404).json({ error: 'project not found' });
    const b = req.body ?? {};
    if (typeof b.title !== 'string' || !b.title.trim()) throw new ApiError(400, 'title is required');
    const record = createRecord(ctx.db, DEFAULT_USER_ID, {
      project_id: req.params.id as string,
      paper_id: optString(b.paper_id) ?? null,
      record_type: typeof b.record_type === 'string' ? b.record_type : undefined,
      title: b.title,
      content: optString(b.content) ?? null,
      formula_latex: optString(b.formula_latex) ?? null,
      data: b.data,
      knowledge_point_ids: optStringArray(b.knowledge_point_ids),
    });
    res.status(201).json(record);
  });

  r.get('/papers/:id', (req, res) => {
    const paper = getPaper(ctx.db, req.params.id as string);
    if (!paper) return res.status(404).json({ error: 'paper not found' });
    res.json(paper);
  });

  r.get('/papers/:id/bibtex', (req, res) => {
    const paper = getPaper(ctx.db, req.params.id as string);
    if (!paper) return res.status(404).json({ error: 'paper not found' });
    res.json({ bibtex: generateBibtex(paper) });
  });

  r.patch('/papers/:id', (req, res) => {
    const b = req.body ?? {};
    const updated = updatePaper(ctx.db, req.params.id as string, {
      project_id: b.project_id !== undefined ? optString(b.project_id) : undefined,
      title: typeof b.title === 'string' ? b.title : undefined,
      authors: b.authors !== undefined ? optString(b.authors) : undefined,
      year: b.year !== undefined ? optNumber(b.year) : undefined,
      journal: b.journal !== undefined ? optString(b.journal) : undefined,
      doi: b.doi !== undefined ? optString(b.doi) : undefined,
      url: b.url !== undefined ? optString(b.url) : undefined,
      abstract: b.abstract !== undefined ? optString(b.abstract) : undefined,
      reading_status: typeof b.reading_status === 'string' ? b.reading_status : undefined,
      tags: b.tags !== undefined ? (optStringArray(b.tags) ?? []) : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'paper not found' });
    res.json(updated);
  });

  r.delete('/papers/:id', (req, res) => {
    if (!deletePaper(ctx.db, req.params.id as string)) return res.status(404).json({ error: 'paper not found' });
    res.status(204).end();
  });

  r.get('/records/:id', (req, res) => {
    const record = getRecord(ctx.db, req.params.id as string);
    if (!record) return res.status(404).json({ error: 'record not found' });
    res.json(record);
  });

  r.patch('/records/:id', (req, res) => {
    const b = req.body ?? {};
    const updated = updateRecord(ctx.db, req.params.id as string, {
      paper_id: b.paper_id !== undefined ? optString(b.paper_id) : undefined,
      record_type: typeof b.record_type === 'string' ? b.record_type : undefined,
      title: typeof b.title === 'string' ? b.title : undefined,
      content: b.content !== undefined ? optString(b.content) : undefined,
      formula_latex: b.formula_latex !== undefined ? optString(b.formula_latex) : undefined,
      data: b.data !== undefined ? b.data : undefined,
      knowledge_point_ids: b.knowledge_point_ids !== undefined ? (optStringArray(b.knowledge_point_ids) ?? []) : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'record not found' });
    res.json(updated);
  });

  r.delete('/records/:id', (req, res) => {
    if (!deleteRecord(ctx.db, req.params.id as string)) return res.status(404).json({ error: 'record not found' });
    res.status(204).end();
  });

  return r;
}
