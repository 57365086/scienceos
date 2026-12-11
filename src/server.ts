import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { ensureDefaultUser, ensureSubjects } from './repos/user.repo.js';
import { seedCurriculum } from './services/curriculum.service.js';
import { buildGraph } from './services/graph.service.js';
import { resumePendingJobs } from './services/import-job.service.js';
import { seedAchievements } from './services/gamification.service.js';
import { seedTextbooks } from './repos/textbook.repo.js';
import { seedCalculus } from './services/content.service.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '127.0.0.1';
const DB_PATH = process.env.SCIENCEOS_DB ?? join(__dirname, '..', 'data', 'scienceos.db');
const STATIC_DIR = process.env.SCIENCEOS_STATIC ?? join(__dirname, '..', 'public');

const db = openDatabase(DB_PATH);
ensureDefaultUser(db);
ensureSubjects(db);
const seed = seedCurriculum(db);
console.log(
  `[scienceos] curriculum seed: created=${seed.created} skipped=${seed.skipped} unresolved=${seed.unresolved.length}`
);
if (seed.unresolved.length > 0) {
  console.warn('[scienceos] unresolved prerequisites:', seed.unresolved);
}
const graph = buildGraph(db);
console.log(
  `[scienceos] graph build: created=${graph.created} missing=${graph.missing.length}`
);
if (graph.missing.length > 0) {
  console.warn('[scienceos] unresolved cross-links:', graph.missing);
}
resumePendingJobs(db).then((n) => {
  if (n > 0) console.log(`[scienceos] resumed ${n} interrupted import job(s)`);
});
seedAchievements(db);
const tb = seedTextbooks(db);
console.log(`[scienceos] textbooks seed: created=${tb.created} skipped=${tb.skipped}`);
const calc = seedCalculus(db);
console.log(`[scienceos] calculus content seed: chapters=${calc.chapters} kps=${calc.knowledge_points}`);

const app = createApp({ db, staticDir: STATIC_DIR });

const server = app.listen(PORT, HOST, () => {
  console.log(`[scienceos] listening on http://${HOST}:${PORT}`);
  console.log(`[scienceos] database: ${DB_PATH}`);
});

function shutdown(signal: string) {
  console.log(`[scienceos] ${signal} received, shutting down...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      /* already closed */
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
