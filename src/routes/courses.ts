import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import {
  addChapter,
  addKnowledgePoint,
  createCourse,
  getCourse,
  getCourseDetail,
  getChapter,
  getKnowledgePoint,
  listCoursesWithFilters,
  listKnowledgePoints,
  updateCourse,
  updateKnowledgePoint,
  type UpdateCourseInput,
  type UpdateKnowledgePointInput,
} from '../repos/course.repo.js';
import { getSubjectByCode, getSubjectById } from '../repos/user.repo.js';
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

function badRequest(message: string): never {
  throw new ApiError(400, message);
}

const REVIEW_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED'];
const COURSE_STATUSES = ['ACTIVE', 'ARCHIVED'];
const COURSE_KINDS = ['USER', 'CURRICULUM', 'EXTERNAL'];
const ACADEMIC_LEVELS = ['BASIC', 'HIGH_SCHOOL', 'UNDERGRAD', 'ADVANCED_UNDERGRAD', 'MASTER', 'PHD', 'FRONTIER'];

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function parseStringArrayField(v: unknown, field: string): string[] | undefined {
  if (v === undefined) return undefined;
  if (!isStringArray(v)) badRequest(`${field} must be an array of strings`);
  return v;
}

function requireStringOrNull(v: unknown, field: string): string | null {
  if (v === null) return null;
  if (typeof v !== 'string') badRequest(`${field} must be a string or null`);
  return v;
}

function parseNullableNumber(v: unknown, field: string): number | null {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) badRequest(`${field} must be a finite number or null`);
  return v;
}

function parseReviewStatus(v: unknown): UpdateCourseInput['review_status'] {
  if (typeof v !== 'string' || !REVIEW_STATUSES.includes(v)) {
    badRequest(`review_status must be one of ${REVIEW_STATUSES.join(', ')}`);
  }
  return v as UpdateCourseInput['review_status'];
}

function optNumber(v: unknown): number | null | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v === null) return null;
  return undefined;
}

function parseKnowledgePointCommon(db: Database, b: Record<string, unknown>): void {
  if (b.name_en !== undefined) requireStringOrNull(b.name_en, 'name_en');
  if (b.subject_id !== undefined) {
    const sid = requireStringOrNull(b.subject_id, 'subject_id');
    if (sid !== null && !getSubjectById(db, sid)) badRequest(`unknown subject_id: ${sid}`);
  }
  if (b.academic_level !== undefined) {
    if (b.academic_level !== null && (typeof b.academic_level !== 'string' || !ACADEMIC_LEVELS.includes(b.academic_level))) {
      badRequest(`academic_level must be null or one of ${ACADEMIC_LEVELS.join(', ')}`);
    }
  }
  if (b.difficulty !== undefined) parseNullableNumber(b.difficulty, 'difficulty');
  if (b.expected_minutes !== undefined) parseNullableNumber(b.expected_minutes, 'expected_minutes');
  for (const field of ['prerequisites', 'next_knowledge', 'cross_discipline', 'references', 'textbooks']) {
    if (b[field] !== undefined) parseStringArrayField(b[field], field);
  }
  for (const field of [
    'definition', 'formula_latex', 'derivation', 'proof', 'example', 'exercise', 'application',
    'common_mistakes', 'rigorous_definition', 'conditions', 'physics_meaning', 'chemistry_meaning', 'dimension',
  ]) {
    if (b[field] !== undefined) requireStringOrNull(b[field], field);
  }
  if (b.review_status !== undefined) parseReviewStatus(b.review_status);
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
      if (b.kind !== undefined && b.kind !== null) {
        if (typeof b.kind !== 'string' || !COURSE_KINDS.includes(b.kind)) {
          badRequest(`kind must be one of ${COURSE_KINDS.join(', ')}`);
        }
      }
      if (b.review_status !== undefined) parseReviewStatus(b.review_status);
      if (b.academic_level !== undefined && b.academic_level !== null) {
        if (typeof b.academic_level !== 'string' || !ACADEMIC_LEVELS.includes(b.academic_level)) {
          badRequest(`academic_level must be one of ${ACADEMIC_LEVELS.join(', ')}`);
        }
      }
      if (b.description !== undefined) requireStringOrNull(b.description, 'description');
      if (b.category !== undefined) requireStringOrNull(b.category, 'category');
      if (b.objectives !== undefined) requireStringOrNull(b.objectives, 'objectives');
      if (b.prerequisites !== undefined && b.prerequisites !== null && !isStringArray(b.prerequisites)) {
        badRequest('prerequisites must be an array of strings');
      }
      if (b.estimated_hours !== undefined) parseNullableNumber(b.estimated_hours, 'estimated_hours');
      if (b.difficulty !== undefined) parseNullableNumber(b.difficulty, 'difficulty');

      let subject_id: string | null = null;
      if (b.subject !== undefined && b.subject !== null) {
        if (typeof b.subject !== 'string') badRequest('subject must be a subject code string');
        const subj = getSubjectByCode(ctx.db, b.subject);
        if (!subj) badRequest(`unknown subject code: ${b.subject}`);
        subject_id = subj.id;
      }
      if (b.subject_id !== undefined) {
        if (b.subject_id !== null && typeof b.subject_id !== 'string') badRequest('subject_id must be a string or null');
        if (typeof b.subject_id === 'string' && !getSubjectById(ctx.db, b.subject_id)) {
          badRequest(`unknown subject_id: ${b.subject_id}`);
        }
        subject_id = b.subject_id;
      }
      const course = createCourse(ctx.db, {
        title: b.title,
        description: optString(b.description) ?? null,
        subject_id,
        academic_level: optString(b.academic_level) ?? null,
        category: optString(b.category) ?? null,
        kind: (optString(b.kind) ?? undefined) as 'USER' | 'CURRICULUM' | 'EXTERNAL' | undefined,
        objectives: optString(b.objectives) ?? null,
        prerequisites: b.prerequisites === null ? undefined : (b.prerequisites as string[] | undefined),
        estimated_hours: b.estimated_hours !== undefined ? parseNullableNumber(b.estimated_hours, 'estimated_hours') : null,
        difficulty: b.difficulty !== undefined ? parseNullableNumber(b.difficulty, 'difficulty') : null,
        review_status: b.review_status !== undefined ? parseReviewStatus(b.review_status) : undefined,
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
      if (b.title !== undefined) {
        if (typeof b.title !== 'string' || b.title.trim() === '') badRequest('title must be a non-empty string');
        input.title = b.title;
      }
      if (b.description !== undefined) input.description = requireStringOrNull(b.description, 'description');
      if (b.subject !== undefined || b.subject_id !== undefined) {
        if (b.subject !== undefined && b.subject !== null) {
          if (typeof b.subject !== 'string') badRequest('subject must be a subject code string');
          const subj = getSubjectByCode(ctx.db, b.subject);
          if (!subj) badRequest(`unknown subject code: ${b.subject}`);
          input.subject_id = subj.id;
        } else if (b.subject === null) {
          input.subject_id = null;
        }
        if (b.subject_id !== undefined) {
          if (b.subject_id !== null && typeof b.subject_id !== 'string') badRequest('subject_id must be a string or null');
          if (typeof b.subject_id === 'string' && !getSubjectById(ctx.db, b.subject_id)) {
            badRequest(`unknown subject_id: ${b.subject_id}`);
          }
          input.subject_id = b.subject_id;
        }
      }
      if (b.academic_level !== undefined) {
        if (b.academic_level !== null && (typeof b.academic_level !== 'string' || !ACADEMIC_LEVELS.includes(b.academic_level))) {
          badRequest(`academic_level must be null or one of ${ACADEMIC_LEVELS.join(', ')}`);
        }
        input.academic_level = b.academic_level;
      }
      if (b.category !== undefined) input.category = requireStringOrNull(b.category, 'category');
      if (b.objectives !== undefined) input.objectives = requireStringOrNull(b.objectives, 'objectives');
      if (b.prerequisites !== undefined) {
        if (b.prerequisites === null) input.prerequisites = [];
        else if (!isStringArray(b.prerequisites)) badRequest('prerequisites must be an array of strings');
        else input.prerequisites = b.prerequisites;
      }
      if (b.estimated_hours !== undefined) input.estimated_hours = parseNullableNumber(b.estimated_hours, 'estimated_hours');
      if (b.difficulty !== undefined) input.difficulty = parseNullableNumber(b.difficulty, 'difficulty');
      if (b.status !== undefined) {
        if (typeof b.status !== 'string' || !COURSE_STATUSES.includes(b.status)) {
          badRequest(`status must be one of ${COURSE_STATUSES.join(', ')}`);
        }
        input.status = b.status;
      }
      if (b.review_status !== undefined) input.review_status = parseReviewStatus(b.review_status);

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
      if (b.position !== undefined && (typeof b.position !== 'number' || !Number.isFinite(b.position))) {
        badRequest('position must be a finite number');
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
      parseKnowledgePointCommon(ctx.db, b);
      let chapterId: string | null = null;
      if (b.chapter_id !== undefined && b.chapter_id !== null) {
        if (typeof b.chapter_id !== 'string') badRequest('chapter_id must be a string or null');
        const chapter = getChapter(ctx.db, b.chapter_id);
        if (!chapter || chapter.course_id !== req.params.id) {
          badRequest('chapter_id does not belong to this course');
        }
        chapterId = b.chapter_id;
      }
      const kp = addKnowledgePoint(ctx.db, req.params.id as string, {
        chapter_id: chapterId,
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
        prerequisites: parseStringArrayField(b.prerequisites, 'prerequisites'),
        next_knowledge: parseStringArrayField(b.next_knowledge, 'next_knowledge'),
        cross_discipline: parseStringArrayField(b.cross_discipline, 'cross_discipline'),
        common_mistakes: optString(b.common_mistakes) ?? null,
        references: parseStringArrayField(b.references, 'references'),
        rigorous_definition: optString(b.rigorous_definition) ?? null,
        conditions: optString(b.conditions) ?? null,
        physics_meaning: optString(b.physics_meaning) ?? null,
        chemistry_meaning: optString(b.chemistry_meaning) ?? null,
        dimension: optString(b.dimension) ?? null,
        textbooks: parseStringArrayField(b.textbooks, 'textbooks'),
        expected_minutes: optNumber(b.expected_minutes) ?? null,
        review_status: b.review_status !== undefined ? parseReviewStatus(b.review_status) : undefined,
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
    if (b.name !== undefined) {
      if (typeof b.name !== 'string' || b.name.trim() === '') badRequest('name must be a non-empty string');
      input.name = b.name;
    }
    parseKnowledgePointCommon(ctx.db, b);
    if (b.name_en !== undefined) input.name_en = optString(b.name_en) ?? null;
    if (b.subject_id !== undefined) input.subject_id = optString(b.subject_id) ?? null;
    if (b.academic_level !== undefined) input.academic_level = optString(b.academic_level) ?? null;
    if (b.difficulty !== undefined) input.difficulty = optNumber(b.difficulty) ?? null;
    if (b.definition !== undefined) input.definition = optString(b.definition) ?? null;
    if (b.formula_latex !== undefined) input.formula_latex = optString(b.formula_latex) ?? null;
    if (b.variables !== undefined) input.variables = b.variables;
    if (b.units !== undefined) input.units = b.units;
    if (b.derivation !== undefined) input.derivation = optString(b.derivation) ?? null;
    if (b.proof !== undefined) input.proof = optString(b.proof) ?? null;
    if (b.example !== undefined) input.example = optString(b.example) ?? null;
    if (b.exercise !== undefined) input.exercise = optString(b.exercise) ?? null;
    if (b.application !== undefined) input.application = optString(b.application) ?? null;
    if (b.prerequisites !== undefined) input.prerequisites = parseStringArrayField(b.prerequisites, 'prerequisites')!;
    if (b.next_knowledge !== undefined) input.next_knowledge = parseStringArrayField(b.next_knowledge, 'next_knowledge')!;
    if (b.cross_discipline !== undefined) input.cross_discipline = parseStringArrayField(b.cross_discipline, 'cross_discipline')!;
    if (b.common_mistakes !== undefined) input.common_mistakes = optString(b.common_mistakes) ?? null;
    if (b.references !== undefined) input.references = parseStringArrayField(b.references, 'references')!;
    if (b.rigorous_definition !== undefined) input.rigorous_definition = optString(b.rigorous_definition) ?? null;
    if (b.conditions !== undefined) input.conditions = optString(b.conditions) ?? null;
    if (b.physics_meaning !== undefined) input.physics_meaning = optString(b.physics_meaning) ?? null;
    if (b.chemistry_meaning !== undefined) input.chemistry_meaning = optString(b.chemistry_meaning) ?? null;
    if (b.dimension !== undefined) input.dimension = optString(b.dimension) ?? null;
    if (b.textbooks !== undefined) input.textbooks = parseStringArrayField(b.textbooks, 'textbooks')!;
    if (b.expected_minutes !== undefined) input.expected_minutes = optNumber(b.expected_minutes) ?? null;
    if (b.review_status !== undefined) input.review_status = parseReviewStatus(b.review_status);

    const kp = updateKnowledgePoint(ctx.db, req.params.id as string, input);
    if (!kp) return res.status(404).json({ error: 'knowledge point not found' });
    res.json(kp);
  });

  return r;
}
