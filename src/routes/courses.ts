import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import {
  addChapter,
  addKnowledgePoint,
  createCourse,
  getCourse,
  getCourseDetail,
  getKnowledgePoint,
  listCoursesWithFilters,
  listKnowledgePoints,
  updateCourse,
  updateKnowledgePoint,
  type UpdateCourseInput,
  type UpdateKnowledgePointInput,
} from '../repos/course.repo.js';
import { getSubjectByCode } from '../repos/user.repo.js';
import { ApiError } from '../services/focus.service.js';

export type RouteContext = { db: Database };

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

function q(req: Request, key: string): string | undefined {
  const v = req.query[key];
  if (typeof v === 'string' && v !== '') return v;
  return undefined;
}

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

export function coursesRouter(ctx: RouteContext): Router {
  const r = Router();

  // List / filter courses
  r.get(
    '/',
    wrap(ctx, (req, res) => {
      const subject = q(req, 'subject');
      const subject_id = subject ? getSubjectByCode(ctx.db, subject)?.id : undefined;
      const courses = listCoursesWithFilters(ctx.db, {
        subject_id,
        academic_level: q(req, 'level'),
        category: q(req, 'category'),
        kind: (q(req, 'kind') as 'USER' | 'CURRICULUM' | 'EXTERNAL') || undefined,
        q: q(req, 'q'),
      });
      res.json(courses);
    })
  );

  // Create a course
  r.post(
    '/',
    wrap(ctx, (req, res) => {
      const b = req.body ?? {};
      if (typeof b.title !== 'string' || b.title.trim() === '') {
        throw new ApiError(400, 'title is required');
      }
      let subject_id: string | null = null;
      if (b.subject) subject_id = getSubjectByCode(ctx.db, String(b.subject))?.id ?? null;
      const course = createCourse(ctx.db, {
        title: b.title,
        description: optString(b.description) ?? null,
        subject_id: b.subject_id ?? subject_id,
        academic_level: optString(b.academic_level) ?? null,
        category: optString(b.category) ?? null,
        kind: optString(b.kind) as 'USER' | 'CURRICULUM' | 'EXTERNAL' | undefined,
        objectives: optString(b.objectives) ?? null,
        prerequisites: optStringArray(b.prerequisites),
        estimated_hours: optNumber(b.estimated_hours) ?? null,
        difficulty: optNumber(b.difficulty) ?? null,
      });
      res.status(201).json(course);
    })
  );

  // Update a course
  r.patch(
    '/:id',
    wrap(ctx, (req, res) => {
      const b = req.body ?? {};
      const input: UpdateCourseInput = {};
      if (typeof b.title === 'string') input.title = b.title;
      if (b.description !== undefined) input.description = optString(b.description);
      if (b.subject_id !== undefined) input.subject_id = optString(b.subject_id);
      if (typeof b.academic_level === 'string' || b.academic_level === null)
        input.academic_level = optString(b.academic_level);
      if (b.category !== undefined) input.category = optString(b.category);
      if (b.objectives !== undefined) input.objectives = optString(b.objectives);
      if (b.prerequisites !== undefined) input.prerequisites = optStringArray(b.prerequisites) ?? [];
      if (b.estimated_hours !== undefined) input.estimated_hours = optNumber(b.estimated_hours);
      if (b.difficulty !== undefined) input.difficulty = optNumber(b.difficulty);
      if (typeof b.status === 'string') input.status = b.status;
      if (typeof b.review_status === 'string') input.review_status = b.review_status as never;

      const course = updateCourse(ctx.db, req.params.id as string, input);
      if (!course) throw new ApiError(404, 'course not found');
      res.json(course);
    })
  );

  // Course detail with chapters, knowledge points, and resolved prerequisites
  r.get(
    '/:id',
    wrap(ctx, (req, res) => {
      const detail = getCourseDetail(ctx.db, req.params.id as string);
      if (!detail) throw new ApiError(404, 'course not found');
      res.json(detail);
    })
  );

  // Add a chapter to a course
  r.post(
    '/:id/chapters',
    wrap(ctx, (req, res) => {
      if (!getCourse(ctx.db, req.params.id as string)) throw new ApiError(404, 'course not found');
      const b = req.body ?? {};
      if (typeof b.title !== 'string' || b.title.trim() === '') {
        throw new ApiError(400, 'title is required');
      }
      const chapter = addChapter(ctx.db, req.params.id as string, {
        title: b.title,
        position: typeof b.position === 'number' ? b.position : undefined,
      });
      res.status(201).json(chapter);
    })
  );

  // Add a knowledge point to a course
  r.post(
    '/:id/knowledge-points',
    wrap(ctx, (req, res) => {
      if (!getCourse(ctx.db, req.params.id as string)) throw new ApiError(404, 'course not found');
      const b = req.body ?? {};
      if (typeof b.name !== 'string' || b.name.trim() === '') {
        throw new ApiError(400, 'name is required');
      }
      const kp = addKnowledgePoint(ctx.db, req.params.id as string, {
        chapter_id: typeof b.chapter_id === 'string' ? b.chapter_id : null,
        name: b.name,
        name_en: optString(b.name_en) ?? null,
        subject_id: optString(b.subject_id) ?? null,
        academic_level: optString(b.academic_level) ?? null,
        difficulty: optNumber(b.difficulty) ?? null,
        definition: optString(b.definition) ?? null,
        formula_latex: optString(b.formula_latex) ?? null,
        variables: b.variables,
        units: b.units,
        derivation: optString(b.derivation) ?? null,
        proof: optString(b.proof) ?? null,
        example: optString(b.example) ?? null,
        exercise: optString(b.exercise) ?? null,
        application: optString(b.application) ?? null,
        prerequisites: optStringArray(b.prerequisites),
        next_knowledge: optStringArray(b.next_knowledge),
        cross_discipline: optStringArray(b.cross_discipline),
        common_mistakes: optString(b.common_mistakes) ?? null,
        references: optStringArray(b.references),
        rigorous_definition: optString(b.rigorous_definition) ?? null,
        conditions: optString(b.conditions) ?? null,
        physics_meaning: optString(b.physics_meaning) ?? null,
        chemistry_meaning: optString(b.chemistry_meaning) ?? null,
        dimension: optString(b.dimension) ?? null,
        textbooks: optStringArray(b.textbooks),
        expected_minutes: optNumber(b.expected_minutes) ?? null,
      });
      res.status(201).json(kp);
    })
  );

  return r;
}

export function knowledgeRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/', (_req, res) => {
    res.json(listKnowledgePoints(ctx.db));
  });

  r.get('/:id', (req, res) => {
    const kp = getKnowledgePoint(ctx.db, req.params.id as string);
    if (!kp) return res.status(404).json({ error: 'knowledge point not found' });
    res.json(kp);
  });

  // Update a knowledge point (PART 4 standard fields).
  r.patch('/:id', (req, res) => {
    const b = req.body ?? {};
    const input: UpdateKnowledgePointInput = {};
    if (typeof b.name === 'string') input.name = b.name;
    if (b.name_en !== undefined) input.name_en = optString(b.name_en);
    if (b.subject_id !== undefined) input.subject_id = optString(b.subject_id);
    if (b.academic_level !== undefined) input.academic_level = optString(b.academic_level);
    if (b.difficulty !== undefined) input.difficulty = optNumber(b.difficulty);
    if (b.definition !== undefined) input.definition = optString(b.definition);
    if (b.formula_latex !== undefined) input.formula_latex = optString(b.formula_latex);
    if (b.variables !== undefined) input.variables = b.variables;
    if (b.units !== undefined) input.units = b.units;
    if (b.derivation !== undefined) input.derivation = optString(b.derivation);
    if (b.proof !== undefined) input.proof = optString(b.proof);
    if (b.example !== undefined) input.example = optString(b.example);
    if (b.exercise !== undefined) input.exercise = optString(b.exercise);
    if (b.application !== undefined) input.application = optString(b.application);
    if (b.prerequisites !== undefined) input.prerequisites = optStringArray(b.prerequisites) ?? [];
    if (b.next_knowledge !== undefined) input.next_knowledge = optStringArray(b.next_knowledge) ?? [];
    if (b.cross_discipline !== undefined) input.cross_discipline = optStringArray(b.cross_discipline) ?? [];
    if (b.common_mistakes !== undefined) input.common_mistakes = optString(b.common_mistakes);
    if (b.references !== undefined) input.references = optStringArray(b.references) ?? [];
    if (b.rigorous_definition !== undefined) input.rigorous_definition = optString(b.rigorous_definition);
    if (b.conditions !== undefined) input.conditions = optString(b.conditions);
    if (b.physics_meaning !== undefined) input.physics_meaning = optString(b.physics_meaning);
    if (b.chemistry_meaning !== undefined) input.chemistry_meaning = optString(b.chemistry_meaning);
    if (b.dimension !== undefined) input.dimension = optString(b.dimension);
    if (b.textbooks !== undefined) input.textbooks = optStringArray(b.textbooks) ?? [];
    if (b.expected_minutes !== undefined) input.expected_minutes = optNumber(b.expected_minutes);
    if (typeof b.review_status === 'string') input.review_status = b.review_status as never;

    const kp = updateKnowledgePoint(ctx.db, req.params.id as string, input);
    if (!kp) return res.status(404).json({ error: 'knowledge point not found' });
    res.json(kp);
  });

  return r;
}
