import express, { type NextFunction, type Request, type Response } from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Database } from './db/database.js';
import { getSubjects } from './repos/user.repo.js';
import { getCurriculumTree, searchAll } from './repos/course.repo.js';
import { coursesRouter, knowledgeRouter, type RouteContext } from './routes/courses.js';
import { dashboardRouter, focusRouter, learningEventsRouter } from './routes/focus.js';
import { graphRouter } from './routes/graph.js';
import { importsRouter, providersRouter } from './routes/imports.js';
import { analyzeTextRouter, importJobsRouter, knowledgeMatchesRouter } from './routes/auto-import.js';
import { aiCallsRouter, aiStatusRouter, tutorRouter } from './routes/tutor.js';
import { masteryRouter, plannerRouter, reviewsRouter } from './routes/planner.js';
import { gamificationRouter, notificationsRouter } from './routes/gamification.js';
import { researchRouter } from './routes/research.js';
import { cardsRouter } from './routes/cards.js';
import { notesRouter } from './routes/notes.js';
import { listTextbooks } from './repos/textbook.repo.js';
import { exportUserData } from './services/export.service.js';
import { DEFAULT_USER_ID } from './repos/user.repo.js';
import { ApiError } from './services/focus.service.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface AppOptions {
  db: Database;
  /** Absolute path to the static frontend directory; undefined disables static serving. */
  staticDir?: string;
}

export function createApp(options: AppOptions): express.Express {
  const app = express();
  const ctx: RouteContext = { db: options.db };

  app.use(express.json({ limit: '1mb' }));

  // --- API ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'scienceos',
      time: new Date().toISOString(),
      db: 'sqlite',
    });
  });

  app.get('/api/subjects', (_req, res) => {
    res.json(getSubjects(options.db));
  });

  app.use('/api/dashboard', dashboardRouter(ctx));
  app.use('/api/courses', coursesRouter(ctx));
  app.use('/api/knowledge-points', knowledgeRouter(ctx));
  app.use('/api/focus-tasks', focusRouter(ctx));
  app.use('/api/learning-events', learningEventsRouter(ctx));
  app.use('/api/graph', graphRouter(ctx));
  app.use('/api/providers', providersRouter());
  app.use('/api/imports', importsRouter(ctx));
  app.use('/api/import-jobs', importJobsRouter(ctx));
  app.use('/api/knowledge-matches', knowledgeMatchesRouter(ctx));
  app.use('/api/analyze-text', analyzeTextRouter(ctx));
  app.use('/api/ai', aiStatusRouter(ctx));
  app.use('/api/ai/calls', aiCallsRouter(ctx));
  app.use('/api/tutor', tutorRouter(ctx));
  app.use('/api/reviews', reviewsRouter(ctx));
  app.use('/api/mastery', masteryRouter(ctx));
  app.use('/api/planner', plannerRouter(ctx));
  app.use('/api/gamification', gamificationRouter(ctx));
  app.use('/api/notifications', notificationsRouter(ctx));
  app.use('/api/research', researchRouter(ctx));
  app.use('/api/cards', cardsRouter(ctx));
  app.use('/api/notes', notesRouter(ctx));

  // 教材库（合法开放资源）
  app.get('/api/textbooks', (req, res) => {
    const subject = typeof req.query.subject === 'string' ? req.query.subject : undefined;
    const course = typeof req.query.course === 'string' ? req.query.course : undefined;
    res.json(listTextbooks(options.db, { subject_code: subject, course_title: course }));
  });

  // Full user data export (PART 21: export notes & learning records).
  app.get('/api/export', (_req, res) => {
    res.setHeader('content-disposition', 'attachment; filename="scienceos-export.json"');
    res.json(exportUserData(options.db, DEFAULT_USER_ID));
  });

  // Curriculum tree (subject -> category -> courses).
  app.get('/api/curriculum', (_req, res) => {
    res.json(getCurriculumTree(options.db));
  });

  // Cross-entity search (courses + knowledge points).
  app.get('/api/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) return res.status(400).json({ error: 'q is required' });
    res.json(searchAll(options.db, q));
  });

  // --- Static frontend (SPA) ---
  const staticDir = options.staticDir ?? join(__dirname, '..', 'public');
  app.use(express.static(staticDir));

  // API 404 (must not swallow the SPA fallback).
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not found' });
  });

  // SPA fallback: serve index.html for non-file routes (Express 5 safe).
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(join(staticDir, 'index.html'), (err) => {
      if (err) res.status(404).send('ScienceOS frontend not found. Run `npm run build` and check `public/`.');
    });
  });

  // --- Error handler ---
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'invalid JSON body' });
      return;
    }
    console.error('[scienceos] unhandled error:', err);
    res.status(500).json({ error: 'internal server error' });
  });

  return app;
}
