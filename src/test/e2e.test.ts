import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../app.js';
import { openDatabase } from '../db/database.js';
import { ensureDefaultUser, ensureSubjects } from '../repos/user.repo.js';
import { seedCurriculum } from '../services/curriculum.service.js';
import { buildGraph } from '../services/graph.service.js';
import { BilibiliProvider } from '../providers/bilibili.js';
import { importExternalCourse } from '../services/import.service.js';
import type { CourseProvider } from '../providers/types.js';
import { addExternalVideo, createExternalCourse } from '../repos/external.repo.js';
import { getImportJobDetail } from '../repos/import-job.repo.js';
import { processJob, startImportJob } from '../services/import-job.service.js';
import { retrieveContext } from '../services/rag.service.js';
import { tutor } from '../services/tutor.service.js';
import { listAiCalls } from '../repos/ai.repo.js';
import { addKnowledgePoint, createCourse, listCoursesWithFilters } from '../repos/course.repo.js';
import { ensureReviewItem, listDue, review } from '../services/review.service.js';
import { createTask, startTask, pauseTask, resumeTask, completeTask } from '../services/focus.service.js';
import { getFocusTask, updateFocusTaskState } from '../repos/focus.repo.js';
import { listActiveDays, todayStats } from '../repos/learning.repo.js';
import { updateNotificationPreferences } from '../repos/gamification.repo.js';
import { localDateKey } from '../lib/util.js';
import { generatePlan } from '../services/planner.service.js';
import { DEFAULT_USER_ID } from '../repos/user.repo.js';
import { getOverview, recordActivity, seedAchievements } from '../services/gamification.service.js';
import { generateDueNotifications } from '../services/notification.service.js';
import { getSubjectByCode } from '../repos/user.repo.js';
import { createPaper, createProject, createRecord, deleteProject, getProject, updateProject } from '../repos/research.repo.js';
import { generateBibtex, getProjectDetail } from '../services/research.service.js';
import { exportUserData } from '../services/export.service.js';
import { resumePendingJobs } from '../services/import-job.service.js';
import { getLearningPath } from '../services/graph.service.js';
import { row, run } from '../db/database.js';

interface ApiResult {
  status: number;
  json: any;
}

async function req(base: string, method: string, path: string, body?: unknown): Promise<ApiResult> {
  const res = await fetch(base + path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  return { status: res.status, json };
}

async function startServer(dbPath: string) {
  const db = openDatabase(dbPath);
  ensureDefaultUser(db);
  ensureSubjects(db);
  const app = createApp({ db });
  const server: Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  return {
    base,
    db,
    close: async () => {
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      db.close();
    },
  };
}

test('health endpoint', async () => {
  const srv = await startServer(':memory:');
  try {
    const r = await req(srv.base, 'GET', '/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.app, 'scienceos');
  } finally {
    await srv.close();
  }
});

test('end-to-end: course → chapter → knowledge point → focus task lifecycle → dashboard', async () => {
  const srv = await startServer(':memory:');
  try {
    // 1. Create a university physics course.
    let r = await req(srv.base, 'POST', '/api/courses', {
      title: '大学物理 · 力学',
      subject: 'PHYSICS',
      academic_level: 'UNDERGRAD',
      description: 'ScienceOS 端到端测试课程',
    });
    assert.equal(r.status, 201, 'create course');
    const course = r.json;
    assert.ok(course.id);

    // 2. Add a chapter.
    r = await req(srv.base, 'POST', `/api/courses/${course.id}/chapters`, { title: '第一章 · 质点运动学' });
    assert.equal(r.status, 201, 'add chapter');
    const chapter = r.json;
    assert.equal(chapter.course_id, course.id);

    // 3. Add a knowledge point.
    r = await req(srv.base, 'POST', `/api/courses/${course.id}/knowledge-points`, {
      chapter_id: chapter.id,
      name: '牛顿第二定律',
      name_en: "Newton's Second Law",
      formula_latex: '\\vec{F} = m \\vec{a}',
      difficulty: 3,
      definition: '动量随时间的变化率等于合外力。',
    });
    assert.equal(r.status, 201, 'add knowledge point');
    const kp = r.json;
    assert.equal(kp.course_id, course.id);

    // Course detail returns chapters + knowledge points.
    r = await req(srv.base, 'GET', `/api/courses/${course.id}`);
    assert.equal(r.json.chapters.length, 1);
    assert.equal(r.json.knowledge_points.length, 1);

    // 4. Create a 25-minute focus task.
    r = await req(srv.base, 'POST', '/api/focus-tasks', {
      course_id: course.id,
      chapter_id: chapter.id,
      knowledge_point_id: kp.id,
      title: '学习牛顿第二定律',
      task_type: 'CONCEPT_LEARNING',
      planned_duration_seconds: 1500,
    });
    assert.equal(r.status, 201, 'create focus task');
    const task = r.json;
    assert.equal(task.status, 'NOT_STARTED');
    assert.equal(task.planned_duration_seconds, 1500);

    // 5-8. start → pause → resume → complete.
    r = await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/start`);
    assert.equal(r.json.status, 'IN_PROGRESS', 'start');

    r = await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/pause`);
    assert.equal(r.json.status, 'PAUSED', 'pause');
    assert.ok(r.json.remaining_seconds <= 1500);

    r = await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/resume`);
    assert.equal(r.json.status, 'IN_PROGRESS', 'resume');

    r = await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/complete`, { notes: '已理解公式与适用条件' });
    assert.equal(r.json.status, 'COMPLETED', 'complete');
    assert.ok(r.json.actual_duration_seconds >= 0);

    // 9. Dashboard reflects the learning record.
    r = await req(srv.base, 'GET', '/api/dashboard');
    assert.equal(r.status, 200);
    const d = r.json;
    assert.ok(d.total_completed_tasks >= 1, 'dashboard total_completed_tasks');
    assert.ok(d.today.completed_tasks >= 1, 'dashboard today completed');
    assert.ok(d.course_count >= 1);
    assert.ok(d.knowledge_point_count >= 1);

    // 10. A learning event was recorded (append-only).
    r = await req(srv.base, 'GET', '/api/learning-events');
    assert.ok(r.json.some((e: any) => e.event_type === 'FOCUS_COMPLETED'), 'learning event recorded');

    // Invalid state transition is rejected (no double-complete).
    r = await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/complete`);
    assert.equal(r.status, 409, 'double complete rejected');
  } finally {
    await srv.close();
  }
});

test('curriculum: seed, tree, search, and course edit', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  const report = seedCurriculum(db);
  assert.ok(report.created > 100, `curriculum seeded (${report.created})`);
  assert.deepEqual(report.unresolved, [], 'no unresolved prerequisite names');

  const app = createApp({ db });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    // Tree: three subjects with categories and courses.
    const tree = await req(base, 'GET', '/api/curriculum');
    assert.equal(tree.json.length, 3, 'three subjects');
    const totalCourses = tree.json.reduce(
      (n: number, s: any) => n + s.categories.reduce((m: number, c: any) => m + c.courses.length, 0),
      0
    );
    assert.ok(totalCourses >= 130, `>=130 curriculum courses (${totalCourses})`);

    // Search for a course by Chinese name.
    const s = await req(base, 'GET', '/api/search?q=' + encodeURIComponent('量子力学'));
    const qm = s.json.courses.find((c: any) => c.title === '量子力学');
    assert.ok(qm, 'search finds 量子力学');

    // Course detail resolves prerequisite names.
    const detail = await req(base, 'GET', `/api/courses/${qm.id}`);
    assert.ok(detail.json.prerequisites.length >= 1, 'prerequisites resolved');

    // Edit course metadata.
    const patch = await req(base, 'PATCH', `/api/courses/${qm.id}`, {
      difficulty: 5,
      objectives: '掌握量子态、算符与测量的数学表述。',
    });
    assert.equal(patch.json.difficulty, 5);
    assert.equal(patch.json.objectives, '掌握量子态、算符与测量的数学表述。');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});

test('graph: build, overview, node, prerequisites, and learning path', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);
  const graph = buildGraph(db);
  assert.ok(graph.created > 100, `graph edges materialized (${graph.created})`);
  assert.deepEqual(graph.missing, [], 'no unresolved cross-links');

  const app = createApp({ db });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    // Overview.
    const ov = await req(base, 'GET', '/api/graph/overview');
    assert.ok(ov.json.node_counts.courses >= 130);
    assert.ok(ov.json.edge_counts.prerequisite >= 100);
    assert.ok(ov.json.edge_counts.cross_disciplinary >= 15);

    // Locate 量子力学.
    const found = await req(base, 'GET', '/api/courses?q=' + encodeURIComponent('量子力学'));
    const qm = found.json.find((c: any) => c.title === '量子力学');
    assert.ok(qm, 'find 量子力学');

    // Node detail: neighbors include prerequisite edges.
    const node = await req(base, 'GET', `/api/graph/node/course/${qm.id}`);
    assert.equal(node.json.node.name, '量子力学');
    assert.ok(node.json.neighbors.length >= 3, 'quantum mechanics has neighbors');
    assert.ok(
      node.json.neighbors.some((n: any) => n.edge.relation_type === 'PREREQUISITE_OF'),
      'has prerequisite relation'
    );

    // Prerequisite closure (upstream).
    const prereqs = await req(base, 'GET', `/api/graph/prerequisites/${qm.id}`);
    assert.ok(prereqs.json.length >= 3, 'prerequisite closure non-trivial');

    // Learning path: topologically ordered, target last, no duplicates.
    const path = await req(base, 'GET', `/api/graph/path/${qm.id}`);
    assert.ok(path.json.length >= 3, 'learning path non-trivial');
    const ids = path.json.map((s: any) => s.course.id);
    assert.equal(new Set(ids).size, ids.length, 'no duplicate courses in path');
    assert.equal(ids[ids.length - 1], qm.id, 'target course is last');

    // Cross-disciplinary edges exist.
    const cross = await req(base, 'GET', '/api/graph/cross');
    assert.ok(cross.json.length >= 15, 'cross-disciplinary edges present');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});

test('bilibili URL parsing (hermetic)', async () => {
  const p = new BilibiliProvider();
  assert.deepEqual(await p.resolve('https://www.bilibili.com/video/BV1GJ411x7h7'), { external_id: 'BV1GJ411x7h7' });
  assert.deepEqual(await p.resolve('https://www.bilibili.com/video/BV1xx411c7mD?p=2'), {
    external_id: 'BV1xx411c7mD',
    page: 2,
  });
  assert.deepEqual(await p.resolve('https://www.bilibili.com/video/av170001/'), { external_id: 'av170001' });
  assert.equal(await p.resolve('https://example.com/foo'), null);
});

test('external course import with mock provider (hermetic)', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);

  const mockProvider: CourseProvider = {
    id: 'mock',
    name: 'Mock',
    async resolve(url) {
      return /mock/.test(url) ? { external_id: 'mock123' } : null;
    },
    async fetchMetadata(id) {
      return {
        provider: 'mock',
        external_id: 'mock123',
        title: '测试课程',
        description: null,
        cover_url: null,
        author: '作者',
        total_pages: 2,
        embed_allowed: true,
        videos: [
          { page: 1, title: '第一讲', cid: '1', duration_seconds: 600 },
          { page: 2, title: '第二讲', cid: '2', duration_seconds: 700 },
        ],
        raw: {},
      };
    },
    buildEmbedUrl(id, page) {
      return `https://mock/embed/${id}?p=${page}`;
    },
  };

  const r1 = await importExternalCourse(db, 'https://mock/video', mockProvider);
  assert.equal(r1.isNew, true);
  assert.equal(r1.course.title, '测试课程');
  const r2 = await importExternalCourse(db, 'https://mock/video', mockProvider);
  assert.equal(r2.isNew, false, 'dedupes by canonical external id');
  assert.equal(r2.course.id, r1.course.id);

  const app = createApp({ db });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const list = await req(base, 'GET', '/api/imports');
    assert.equal(list.json.length, 1);
    const detail = await req(base, 'GET', `/api/imports/${r1.course.id}`);
    assert.equal(detail.json.videos.length, 2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});

test('auto import: science title produces reviewable matches and plan; non-science yields none', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);
  buildGraph(db);

  // Science-titled external course.
  const sci = createExternalCourse(db, {
    provider: 'bilibili',
    source_url: 'https://www.bilibili.com/video/BVsci',
    external_id: 'BVsci',
    title: '大学物理：量子力学入门',
    description: '本课程讲授量子力学基本概念。',
    cover_url: null,
    author: '老师',
    total_pages: 1,
    embed_allowed: true,
    meta_json: null,
  });
  addExternalVideo(db, sci.id, { page: 1, title: '第1讲 量子力学基础', cid: '1', duration_seconds: 600 }, 0);

  const job1 = startImportJob(db, sci.id);
  await processJob(db, job1.id);
  const d1 = getImportJobDetail(db, job1.id)!;
  assert.equal(d1.status, 'AWAITING_REVIEW');
  const qm = d1.matches.find((m) => m.matched_name === '量子力学');
  assert.ok(qm, 'matches 量子力学');
  assert.equal(qm.confidence, 'HIGH');
  assert.ok(d1.plan, 'generates learning plan');
  assert.ok(d1.logs.length >= 6, 'records stage logs');

  // Non-science title: honest zero matches, no fabrication.
  const music = createExternalCourse(db, {
    provider: 'bilibili',
    source_url: 'https://www.bilibili.com/video/BVmusic',
    external_id: 'BVmusic',
    title: '某音乐视频',
    description: null,
    cover_url: null,
    author: null,
    total_pages: 1,
    embed_allowed: true,
    meta_json: null,
  });
  const job2 = startImportJob(db, music.id);
  await processJob(db, job2.id);
  const d2 = getImportJobDetail(db, job2.id)!;
  assert.equal(d2.status, 'COMPLETED');
  assert.equal(d2.matches.length, 0, 'no fabricated matches');

  db.close();
});

test('tutor: RAG fallback retrieves grounded context and logs call', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);
  buildGraph(db);

  const ctx = retrieveContext(db, '量子力学需要哪些数学基础？');
  const qm = ctx.courses.find((c) => c.name === '量子力学');
  assert.ok(qm, 'retrieves 量子力学');
  assert.ok(qm.prerequisites.includes('向量空间'), 'lists linear algebra prerequisite');

  const res = await tutor(db, '量子力学需要哪些数学基础？', { level: 'UNDERGRAD' });
  assert.equal(res.llm_used, false, 'no LLM configured -> fallback');
  assert.ok(res.answer_text.includes('量子力学'), 'answer mentions the course');
  assert.ok(res.courses.some((c) => c.name === '量子力学'));
  assert.ok(res.answer_type_notes.length >= 1, 'labels answer types');

  const calls = listAiCalls(db);
  assert.equal(calls.length, 1, 'AI call logged');
  assert.equal(calls[0].status, 'FALLBACK');

  db.close();
});

test('review scheduling + planner generation', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);
  buildGraph(db);

  const c = createCourse(db, { title: '力学', kind: 'USER' });
  const kp = addKnowledgePoint(db, c.id, { name: '牛顿第二定律', definition: 'F=ma', formula_latex: 'F=ma' });

  const r1 = review(db, DEFAULT_USER_ID, kp.id, 3); // Good
  assert.equal(r1.review_count, 1);
  assert.ok(r1.stability_days > 1, 'stability grows after Good rating');
  assert.ok(r1.mastery.recall > 0, 'recall mastery increases');
  assert.ok(r1.next_review && r1.next_review > new Date().toISOString(), 'schedules a future review');

  assert.equal(listDue(db, DEFAULT_USER_ID).length, 0, 'no longer due after Good review');

  // A new, unreviewed item is due immediately.
  const c2 = createCourse(db, { title: '电学', kind: 'USER' });
  const kp2 = addKnowledgePoint(db, c2.id, { name: '欧姆定律', definition: 'U=IR' });
  ensureReviewItem(db, DEFAULT_USER_ID, kp2.id);
  assert.equal(listDue(db, DEFAULT_USER_ID).length, 1);

  // Planner: 30 minutes targeting 量子力学.
  const qm = listCoursesWithFilters(db, { kind: 'CURRICULUM', q: '量子力学' })[0];
  const plan = generatePlan(db, DEFAULT_USER_ID, { available_minutes: 30, target_course_id: qm.id });
  assert.ok(plan.tasks.length >= 2, 'plan has review + learn tasks');
  assert.equal(plan.tasks[0].task_type, 'REVIEW', 'reviews scheduled first');
  assert.ok(plan.tasks.some((t) => t.task_type === 'LEARN'), 'learning path tasks present');
  const total = plan.tasks.reduce((s, t) => s + t.estimated_minutes, 0);
  assert.ok(total <= 30, 'respects time budget');

  db.close();
});

test('gamification: XP dedupe, streak, achievements, notification preferences', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);
  buildGraph(db);
  seedAchievements(db);

  const r1 = recordActivity(db, DEFAULT_USER_ID, { xp: 10, reason: '有效学习', sourceType: 'focus_task', sourceId: 'f1' });
  assert.equal(r1.awarded, true);
  const r2 = recordActivity(db, DEFAULT_USER_ID, { xp: 10, reason: '有效学习', sourceType: 'focus_task', sourceId: 'f1' });
  assert.equal(r2.awarded, false, 'duplicate not awarded');

  const ov = getOverview(db, DEFAULT_USER_ID);
  assert.equal(ov.stats.xp_total, 10);
  assert.equal(ov.stats.streak_current, 1);
  assert.equal(Object.values(ov.heatmap).reduce((s, v) => s + v, 0), 10, 'duplicate does not inflate heatmap');
  assert.ok(ov.achievements.unlocked.some((a) => a.code === 'FIRST_STEP'));

  const c = createCourse(db, { title: '力学', kind: 'USER' });
  const kp = addKnowledgePoint(db, c.id, { name: '牛顿第二定律', definition: 'F=ma' });
  ensureReviewItem(db, DEFAULT_USER_ID, kp.id);

  const due = generateDueNotifications(db, DEFAULT_USER_ID);
  assert.ok(due.some((n) => n.type === 'review'), 'review reminder generated');
  const due2 = generateDueNotifications(db, DEFAULT_USER_ID);
  assert.equal(due2.length, 0, 'no duplicate notifications in same day');

  db.close();
});

test('research workspace: project, paper, record, bibtex', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);

  const physics = getSubjectByCode(db, 'PHYSICS');
  const c = createCourse(db, { title: '量子力学', kind: 'CURRICULUM', subject_id: physics?.id ?? null });
  const kp = addKnowledgePoint(db, c.id, { name: '波函数', definition: '描述量子态的函数' });

  const project = createProject(db, DEFAULT_USER_ID, {
    title: '拓扑物态的数值研究',
    research_question: '拓扑不变量如何用数值方法计算？',
    hypothesis: '陈数可由格点模型直接数值计算。',
    subject_ids: physics ? [physics.id] : [],
    knowledge_point_ids: [kp.id],
  });
  const paper = createPaper(db, DEFAULT_USER_ID, {
    project_id: project.id,
    title: 'Quantized Hall Conductance in a Two-Dimensional Periodic Potential',
    authors: 'D. J. Thouless, M. Kohmoto, M. P. Nightingale, M. den Nijs',
    year: 1982,
    journal: 'Physical Review Letters',
    doi: '10.1103/PhysRevLett.49.405',
  });
  createRecord(db, DEFAULT_USER_ID, {
    project_id: project.id,
    record_type: 'NOTE',
    title: '文献笔记',
    content: 'TKNN 给出陈数的拓扑诠释。',
    formula_latex: '\\sigma_{xy} = \\frac{e^2}{h} C',
  });

  const detail = getProjectDetail(db, project.id)!;
  assert.equal(detail.subjects.length, 1);
  assert.equal(detail.knowledge_points.length, 1);
  assert.equal(detail.papers.length, 1);
  assert.equal(detail.records.length, 1);

  const bib = generateBibtex(paper);
  assert.ok(bib.includes('@article'));
  assert.ok(bib.includes('Quantized Hall Conductance'));

  updateProject(db, project.id, { progress: 0.5, status: 'PAUSED' });
  const updated = getProject(db, project.id)!;
  assert.equal(updated.progress, 0.5);
  assert.equal(updated.status, 'PAUSED');

  db.close();
});

test('data export includes user data', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);
  buildGraph(db);
  recordActivity(db, DEFAULT_USER_ID, { xp: 5, reason: '有效学习', sourceType: 'test', sourceId: 't1' });

  const exp = exportUserData(db, DEFAULT_USER_ID) as Record<string, any>;
  assert.ok(exp.exported_at);
  assert.ok(exp.user);
  assert.ok(Array.isArray(exp.courses) && exp.courses.length >= 100);
  assert.ok(Array.isArray(exp.xp_transactions) && exp.xp_transactions.length === 1);
  assert.ok(Array.isArray(exp.graph_edges) && exp.graph_edges.length > 0);
  db.close();
});

test('cascade delete removes dependent records', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);

  const proj = createProject(db, DEFAULT_USER_ID, { title: 'P' });
  createRecord(db, DEFAULT_USER_ID, { project_id: proj.id, title: 'R' });
  assert.equal(getProjectDetail(db, proj.id)!.records.length, 1);

  deleteProject(db, proj.id);
  assert.equal(getProject(db, proj.id), undefined);
  const n = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM research_records WHERE project_id = ?`, proj.id);
  assert.equal(n?.n ?? 0, 0, 'records cascaded on project delete');
  db.close();
});

test('import job resume after interruption', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);

  const ec = createExternalCourse(db, {
    provider: 'bilibili', source_url: 'https://bilibili.com/video/BVx', external_id: 'BVx',
    title: '大学物理：量子力学入门', description: null, cover_url: null, author: null,
    total_pages: 1, embed_allowed: true, meta_json: null,
  });
  const job = startImportJob(db, ec.id); // created but not processed (simulates a crash)
  const resumed = await resumePendingJobs(db);
  assert.equal(resumed, 1);
  const detail = getImportJobDetail(db, job.id)!;
  assert.ok(['AWAITING_REVIEW', 'COMPLETED'].includes(detail.status));
  db.close();
});

test('graph learning path computes quickly', async () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedCurriculum(db);
  buildGraph(db);

  const qm = listCoursesWithFilters(db, { kind: 'CURRICULUM', q: '量子力学' })[0];
  const t0 = Date.now();
  const path = getLearningPath(db, qm.id);
  const ms = Date.now() - t0;
  assert.ok(path.length >= 10);
  assert.ok(ms < 2000, `learning path fast (${ms}ms)`);
  db.close();
});

test('restart recovery: paused task survives DB reopen and can resume/complete', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'scienceos-'));
  const dbPath = join(dir, 'test.db');
  let srv = await startServer(dbPath);
  try {
    // Create, start, pause (simulates: close the app while paused).
    let r = await req(srv.base, 'POST', '/api/focus-tasks', {
      title: '重启恢复测试',
      planned_duration_seconds: 1500,
    });
    assert.equal(r.status, 201);
    const task = r.json;
    await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/start`);
    await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/pause`);
    await srv.close();

    // "Reopen" the app on the same database file.
    srv = await startServer(dbPath);
    r = await req(srv.base, 'GET', '/api/focus-tasks/active');
    assert.equal(r.json.id, task.id, 'active task recovered after restart');
    assert.equal(r.json.status, 'PAUSED');
    assert.ok(r.json.remaining_seconds <= 1500, 'remaining seconds preserved');

    // Resume and complete.
    await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/resume`);
    r = await req(srv.base, 'POST', `/api/focus-tasks/${task.id}/complete`);
    assert.equal(r.json.status, 'COMPLETED');
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('focus: paused task cannot be restarted and completion persists accumulated time', () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);

  const task = createTask(db, { user_id: DEFAULT_USER_ID, title: '累计时长测试', planned_duration_seconds: 1500 });
  startTask(db, task.id);
  updateFocusTaskState(db, task.id, { last_resumed_at: new Date(Date.now() - 90_000).toISOString() });

  const paused = pauseTask(db, task.id);
  assert.ok(paused.accumulated_seconds >= 90, 'pause persists elapsed time');
  assert.throws(() => startTask(db, task.id), /Cannot start a PAUSED task/, 'restart rejected');

  const resumed = resumeTask(db, task.id);
  assert.equal(resumed.accumulated_seconds, paused.accumulated_seconds, 'resume preserves elapsed time');
  updateFocusTaskState(db, task.id, { last_resumed_at: new Date(Date.now() - 30_000).toISOString() });

  const done = completeTask(db, task.id);
  assert.ok(done.accumulated_seconds >= 120, 'completion includes all focused time');
  assert.equal(done.remaining_seconds, Math.max(0, done.planned_duration_seconds - done.accumulated_seconds));

  const stored = getFocusTask(db, task.id)!;
  assert.equal(stored.accumulated_seconds, stored.actual_duration_seconds, 'stored accumulated/actual agree');
  db.close();
});

test('planner: task completion is idempotent and review tasks award XP', async () => {
  const srv = await startServer(':memory:');
  try {
    let r = await req(srv.base, 'POST', '/api/courses', { title: '复习计划测试' });
    const course = r.json;
    r = await req(srv.base, 'POST', `/api/courses/${course.id}/knowledge-points`, { name: '极限' });
    const kp = r.json;

    r = await req(srv.base, 'POST', '/api/reviews', { knowledge_point_id: kp.id });
    assert.equal(r.status, 201);
    assert.equal(r.json.knowledge_point_name, '极限', 'review returns a view');

    r = await req(srv.base, 'POST', '/api/planner/generate', { available_minutes: 10 });
    const task = r.json.tasks.find((t: any) => t.ref_type === 'knowledge_point');
    assert.ok(task, 'review task scheduled');

    r = await req(srv.base, 'POST', `/api/planner/tasks/${task.id}/complete`);
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'DONE');
    r = await req(srv.base, 'POST', `/api/planner/tasks/${task.id}/complete`);
    assert.equal(r.status, 409, 'double completion rejected');

    const events = row<{ n: number }>(srv.db, `SELECT COUNT(*) AS n FROM learning_events WHERE event_type='PLAN_TASK_COMPLETED'`);
    assert.equal(events?.n, 1, 'learning event recorded once');
    const xp = row<{ n: number }>(srv.db, `SELECT COUNT(*) AS n FROM xp_transactions WHERE reason='完成计划任务'`);
    assert.equal(xp?.n, 1, 'plan XP awarded once');
  } finally {
    await srv.close();
  }
});

test('review/mastery: invalid knowledge points and dimensions return 4xx', async () => {
  const srv = await startServer(':memory:');
  try {
    let r = await req(srv.base, 'POST', '/api/reviews', {});
    assert.equal(r.status, 400);
    r = await req(srv.base, 'POST', '/api/reviews', { knowledge_point_id: 'missing-kp' });
    assert.equal(r.status, 404, 'unknown knowledge point rejected');
    r = await req(srv.base, 'PATCH', '/api/mastery/missing-kp', { dimension: 'bogus', value: 0.5 });
    assert.equal(r.status, 400, 'invalid dimension rejected');
    r = await req(srv.base, 'PATCH', '/api/mastery/missing-kp', { dimension: 'recall', value: 0.5 });
    assert.equal(r.status, 404, 'unknown knowledge point rejected for mastery');
  } finally {
    await srv.close();
  }
});

test('courses: invalid enums, empty titles, and foreign chapters are rejected', async () => {
  const srv = await startServer(':memory:');
  try {
    let r = await req(srv.base, 'POST', '/api/courses', { title: '课程 A' });
    const a = r.json;
    r = await req(srv.base, 'POST', '/api/courses', { title: '课程 B' });
    const b = r.json;
    r = await req(srv.base, 'POST', `/api/courses/${b.id}/chapters`, { title: 'B 章节' });
    const chapter = r.json;

    r = await req(srv.base, 'PATCH', `/api/courses/${a.id}`, { title: '   ' });
    assert.equal(r.status, 400, 'empty title rejected');
    r = await req(srv.base, 'PATCH', `/api/courses/${a.id}`, { status: 'BOGUS' });
    assert.equal(r.status, 400, 'invalid course status rejected');
    r = await req(srv.base, 'PATCH', `/api/courses/${a.id}`, { review_status: 'BOGUS' });
    assert.equal(r.status, 400, 'invalid review status rejected');
    r = await req(srv.base, 'POST', `/api/courses/${a.id}/knowledge-points`, {
      name: '跨课程章节', chapter_id: chapter.id,
    });
    assert.equal(r.status, 400, 'chapter must belong to the course');
  } finally {
    await srv.close();
  }
});

test('gamification: REVIEW_10 uses the actual review XP reason', () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);
  seedAchievements(db);

  for (let i = 0; i < 10; i += 1) {
    recordActivity(db, DEFAULT_USER_ID, {
      xp: 1, reason: '完成复习', sourceType: 'review', sourceId: `kp:${i}`,
    });
  }
  const ov = getOverview(db, DEFAULT_USER_ID);
  assert.ok(ov.achievements.unlocked.some((a) => a.code === 'REVIEW_10'), 'REVIEW_10 unlocked');
  db.close();
});

test('local-day stats and notification dedupe use local dates', () => {
  const db = openDatabase(':memory:');
  ensureDefaultUser(db);
  ensureSubjects(db);

  const offsetMinutes = -new Date().getTimezoneOffset();
  const localMoment = new Date();
  localMoment.setHours(offsetMinutes > 0 ? 0 : 23, 30, 0, 0);
  const today = localDateKey();
  run(
    db,
    `INSERT INTO learning_events (id, user_id, event_type, duration_seconds, xp, created_at)
     VALUES (?,?,?,?,?,?)`,
    'event-local-day', DEFAULT_USER_ID, 'FOCUS_COMPLETED', 120, 3, localMoment.toISOString()
  );

  const stats = todayStats(db, DEFAULT_USER_ID, today);
  assert.equal(stats.focused_seconds, 120, 'today stats include local-day event');
  assert.equal(stats.completed_tasks, 1);
  assert.ok(listActiveDays(db, DEFAULT_USER_ID).includes(today), 'active day is local date');

  updateNotificationPreferences(db, DEFAULT_USER_ID, {
    review_reminder: 0, streak_reminder: 0, achievement_reminder: 0,
  });
  const first = generateDueNotifications(db, DEFAULT_USER_ID);
  const daily = first.find((n) => n.type === 'daily');
  assert.ok(daily, 'daily reminder generated');
  run(db, `UPDATE notifications SET created_at = ? WHERE id = ?`, localMoment.toISOString(), daily!.id);
  const second = generateDueNotifications(db, DEFAULT_USER_ID);
  assert.equal(second.length, 0, 'same local-day notification not duplicated');
  db.close();
});

test('graph: edges validate nodes, reject self-loops/cycles, and keep paths finite', async () => {
  const srv = await startServer(':memory:');
  try {
    const a = (await req(srv.base, 'POST', '/api/courses', { title: '图论先修 A' })).json;
    const b = (await req(srv.base, 'POST', '/api/courses', { title: '图论先修 B' })).json;
    const c = (await req(srv.base, 'POST', '/api/courses', { title: '图论先修 C' })).json;

    let r = await req(srv.base, 'POST', '/api/graph/edges', {
      source_type: 'course', source_id: a.id, target_type: 'course', target_id: 'missing', relation_type: 'PREREQUISITE_OF',
    });
    assert.equal(r.status, 400, 'missing target rejected');

    r = await req(srv.base, 'POST', '/api/graph/edges', {
      source_type: 'course', source_id: a.id, target_type: 'course', target_id: a.id, relation_type: 'RELATED_TO',
    });
    assert.equal(r.status, 400, 'self-loop rejected');

    r = await req(srv.base, 'POST', '/api/graph/edges', {
      source_type: 'course', source_id: a.id, target_type: 'course', target_id: b.id, relation_type: 'PREREQUISITE_OF',
    });
    assert.equal(r.status, 201);
    r = await req(srv.base, 'POST', '/api/graph/edges', {
      source_type: 'course', source_id: b.id, target_type: 'course', target_id: c.id, relation_type: 'PREREQUISITE_OF',
    });
    assert.equal(r.status, 201);

    r = await req(srv.base, 'POST', '/api/graph/edges', {
      source_type: 'course', source_id: c.id, target_type: 'course', target_id: a.id, relation_type: 'PREREQUISITE_OF',
    });
    assert.equal(r.status, 400, 'transitive prerequisite cycle rejected');

    r = await req(srv.base, 'POST', '/api/graph/edges', {
      source_type: 'course', source_id: a.id, target_type: 'course', target_id: b.id, relation_type: 'PREREQUISITE_OF',
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.duplicated, true, 'duplicate edge is idempotent');

    r = await req(srv.base, 'GET', `/api/graph/path/${c.id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.map((s: any) => s.course.id), [a.id, b.id, c.id], 'learning path ordered foundations first');
  } finally {
    await srv.close();
  }
});

test('flashcards: SM-2 scheduling, validation, CRUD and knowledge-point generation', async () => {
  const srv = await startServer(':memory:');
  try {
    let r = await req(srv.base, 'POST', '/api/cards', { front: '  ', back: 'x' });
    assert.equal(r.status, 400, 'empty front rejected');
    r = await req(srv.base, 'POST', '/api/cards', { front: 'Q', back: 'A', knowledge_point_id: 'missing-kp' });
    assert.equal(r.status, 404, 'unknown knowledge point rejected');

    r = await req(srv.base, 'POST', '/api/cards', {
      front: '2 + 2 = ?', back: '4', tags: ['math', '基础', 'math'],
    });
    assert.equal(r.status, 201);
    const card = r.json;
    assert.deepEqual(card.tags, ['math', '基础'], 'tags deduped');
    assert.equal(card.repetitions, 0);
    assert.equal(card.is_due, true);

    r = await req(srv.base, 'GET', '/api/cards/due');
    assert.ok(r.json.some((c: any) => c.id === card.id), 'new card is due immediately');

    r = await req(srv.base, 'POST', `/api/cards/${card.id}/review`, { rating: 5 });
    assert.equal(r.status, 400, 'invalid rating rejected');

    r = await req(srv.base, 'POST', `/api/cards/${card.id}/review`, { rating: 3 });
    assert.equal(r.status, 200);
    assert.equal(r.json.repetitions, 1);
    assert.equal(r.json.interval_days, 1);
    assert.equal(r.json.review_count, 1);
    assert.ok(new Date(r.json.due_at).getTime() > Date.now() + 23 * 3600 * 1000, 'good schedules next day');

    r = await req(srv.base, 'POST', `/api/cards/${card.id}/review`, { rating: 3 });
    assert.equal(r.json.repetitions, 2);
    assert.equal(r.json.interval_days, 3, 'second good review uses 3-day step');

    r = await req(srv.base, 'POST', `/api/cards/${card.id}/review`, { rating: 1 });
    assert.equal(r.json.repetitions, 0);
    assert.equal(r.json.lapses, 1);
    assert.equal(r.json.interval_days, 0);
    assert.ok(new Date(r.json.due_at).getTime() <= Date.now() + 15 * 60 * 1000, 'again schedules 10-minute relearn');

    r = await req(srv.base, 'PATCH', `/api/cards/${card.id}`, { front: 'updated question?' });
    assert.equal(r.status, 200);
    assert.equal(r.json.front, 'updated question?');

    const course = (await req(srv.base, 'POST', '/api/courses', { title: '卡片课程' })).json;
    const kp = (await req(srv.base, 'POST', `/api/courses/${course.id}/knowledge-points`, {
      name: '熵增原理', definition: '孤立系统熵不减', formula_latex: '\\Delta S \\ge 0',
    })).json;
    r = await req(srv.base, 'POST', `/api/cards/from-kp/${kp.id}`);
    assert.equal(r.status, 201);
    assert.equal(r.json.front, '熵增原理');
    assert.ok(r.json.back.includes('孤立系统熵不减'));
    assert.equal(r.json.knowledge_point_id, kp.id);

    r = await req(srv.base, 'DELETE', `/api/cards/${card.id}`);
    assert.equal(r.status, 204);
    r = await req(srv.base, 'DELETE', `/api/cards/${card.id}`);
    assert.equal(r.status, 404, 'deleting twice returns 404');

    r = await req(srv.base, 'GET', '/api/export');
    assert.ok(r.json.flashcards.length >= 1, 'flashcards included in full export');
  } finally {
    await srv.close();
  }
});

test('notes: wiki links, backlinks, validation, markdown export and link cleanup', async () => {
  const srv = await startServer(':memory:');
  try {
    let r = await req(srv.base, 'POST', '/api/notes', { title: '   ', content: 'x' });
    assert.equal(r.status, 400, 'empty title rejected');

    r = await req(srv.base, 'POST', '/api/notes', {
      title: '笔记 B', content: '参见 [[笔记 A]] 与 [[不存在的笔记]] 以及 [[笔记 A|别名]]',
    });
    assert.equal(r.status, 201);
    const b = r.json;
    assert.equal(b.outgoing.length, 2, 'duplicate wiki links deduped');
    assert.ok(b.outgoing.every((l: any) => !l.resolved), 'unresolved before target exists');

    r = await req(srv.base, 'POST', '/api/notes', {
      title: '笔记 a', content: '# 笔记 A\n\n内容 $E=mc^2$',
    });
    assert.equal(r.status, 201);
    const a = r.json;
    assert.equal(a.backlinks.length, 1, 'case-insensitive title resolves backlink');
    assert.equal(a.backlinks[0].source_note_id, b.id);

    r = await req(srv.base, 'GET', `/api/notes/${b.id}`);
    assert.ok(r.json.outgoing.some((l: any) => l.resolved && l.target_note_id === a.id), 'outgoing link resolved');

    r = await req(srv.base, 'POST', '/api/notes', { title: '笔记 A', content: 'duplicate title' });
    assert.equal(r.status, 409, 'duplicate title rejected case-insensitively');

    r = await req(srv.base, 'PATCH', `/api/notes/${b.id}`, {
      title: '笔记 B2', content: '更新后仍链接 [[笔记 A]]', tags: ['复习'],
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.title, '笔记 B2');
    assert.deepEqual(r.json.tags, ['复习']);

    r = await req(srv.base, 'GET', `/api/notes/${a.id}`);
    assert.equal(r.json.backlinks[0].source_title, '笔记 B2', 'backlink reflects renamed source');

    r = await req(srv.base, 'GET', '/api/notes');
    assert.equal(r.json.length, 2);

    const exportRes = await fetch(srv.base + '/api/notes/export/markdown');
    assert.equal(exportRes.status, 200);
    assert.ok((exportRes.headers.get('content-type') || '').includes('text/markdown'));
    const md = await exportRes.text();
    assert.ok(md.includes('# 笔记 A'));
    assert.ok(md.includes('[[笔记 A]]'));

    const singleRes = await fetch(srv.base + `/api/notes/${a.id}/markdown`);
    assert.equal(singleRes.status, 200);
    assert.ok((await singleRes.text()).includes('# 笔记 a'));

    r = await req(srv.base, 'DELETE', `/api/notes/${a.id}`);
    assert.equal(r.status, 204);
    r = await req(srv.base, 'GET', `/api/notes/${b.id}`);
    assert.ok(r.json.outgoing.every((l: any) => !l.resolved), 'deleting target makes links unresolved');

    r = await req(srv.base, 'GET', '/api/export');
    assert.equal(r.json.notes.length, 1);
    assert.equal(r.json.note_links.length, 1);
  } finally {
    await srv.close();
  }
});

test('research: OpenAlex DOI lookup/import and BibTeX library export (hermetic mock)', async () => {
  const mock = createServer((req, res) => {
    if (req.url && req.url.includes('10.9999')) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{}');
      return;
    }
    const work = {
      id: 'https://openalex.org/W123',
      doi: 'https://doi.org/10.1000/test',
      display_name: 'Test Work',
      publication_year: 2024,
      cited_by_count: 7,
      authorships: [
        { author: { display_name: 'Ada Lovelace' } },
        { author: { display_name: 'Alan Turing' } },
      ],
      primary_location: { source: { display_name: 'Journal of Tests' }, landing_page_url: 'https://example.org/work' },
      abstract_inverted_index: { Hello: [0], world: [1], 'abstract.': [2] },
    };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(work));
  });
  await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const mockAddr = mock.address() as AddressInfo;
  const prevBase = process.env.SCIENCEOS_OPENALEX_BASE_URL;
  process.env.SCIENCEOS_OPENALEX_BASE_URL = `http://127.0.0.1:${mockAddr.port}`;
  const srv = await startServer(':memory:');
  try {
    const project = (await req(srv.base, 'POST', '/api/research/projects', { title: '文献测试' })).json;
    let r = await req(srv.base, 'GET', '/api/research/openalex?doi=not-a-doi');
    assert.equal(r.status, 400, 'invalid DOI rejected');

    r = await req(srv.base, 'GET', '/api/research/openalex?doi=' + encodeURIComponent('https://doi.org/10.1000/test'));
    assert.equal(r.status, 200);
    assert.equal(r.json.title, 'Test Work');
    assert.equal(r.json.authors, 'Ada Lovelace, Alan Turing');
    assert.equal(r.json.year, 2024);
    assert.equal(r.json.journal, 'Journal of Tests');
    assert.equal(r.json.doi, '10.1000/test');
    assert.equal(r.json.abstract, 'Hello world abstract.');

    r = await req(srv.base, 'POST', `/api/research/projects/${project.id}/papers/openalex`, { doi: '10.1000/test' });
    assert.equal(r.status, 201);
    assert.equal(r.json.title, 'Test Work');
    assert.equal(r.json.project_id, project.id);
    assert.equal(r.json.doi, '10.1000/test');

    r = await req(srv.base, 'GET', '/api/research/openalex?doi=' + encodeURIComponent('10.9999/missing'));
    assert.equal(r.status, 404, 'OpenAlex 404 surfaced');

    r = await req(srv.base, 'GET', '/api/research/biblio');
    assert.equal(r.status, 200);
    assert.equal(r.json.count, 1);
    assert.ok(r.json.bibtex.includes('@article{'));
    assert.ok(r.json.bibtex.includes('Test Work'));
  } finally {
    await srv.close();
    await new Promise<void>((resolve) => mock.close(() => resolve()));
    if (prevBase === undefined) delete process.env.SCIENCEOS_OPENALEX_BASE_URL;
    else process.env.SCIENCEOS_OPENALEX_BASE_URL = prevBase;
  }
});
