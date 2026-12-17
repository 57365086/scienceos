import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId, parseJson } from '../lib/util.js';
import { getTextbooksForCourse } from './textbook.repo.js';
import type {
  Chapter,
  Course,
  CourseDetail,
  CourseKind,
  CurriculumCategory,
  CurriculumSubjectNode,
  KnowledgePoint,
  ReviewStatus,
  SearchResult,
  Subject,
} from '../models/types.js';

export interface CreateCourseInput {
  title: string;
  description?: string | null;
  subject_id?: string | null;
  academic_level?: string | null;
  category?: string | null;
  kind?: CourseKind;
  objectives?: string | null;
  prerequisites?: string[];
  estimated_hours?: number | null;
  difficulty?: number | null;
  review_status?: ReviewStatus;
}

export interface UpdateCourseInput {
  title?: string;
  description?: string | null;
  subject_id?: string | null;
  academic_level?: string | null;
  category?: string | null;
  objectives?: string | null;
  prerequisites?: string[];
  estimated_hours?: number | null;
  difficulty?: number | null;
  status?: string;
  review_status?: ReviewStatus;
}

export interface CreateChapterInput {
  title: string;
  position?: number;
}

export interface CreateKnowledgePointInput {
  chapter_id?: string | null;
  name: string;
  name_en?: string | null;
  subject_id?: string | null;
  academic_level?: string | null;
  difficulty?: number | null;
  definition?: string | null;
  formula_latex?: string | null;
  variables?: unknown;
  units?: unknown;
  derivation?: string | null;
  proof?: string | null;
  example?: string | null;
  exercise?: string | null;
  application?: string | null;
  prerequisites?: string[];
  next_knowledge?: string[];
  cross_discipline?: string[];
  common_mistakes?: string | null;
  references?: string[];
  rigorous_definition?: string | null;
  conditions?: string | null;
  physics_meaning?: string | null;
  chemistry_meaning?: string | null;
  dimension?: string | null;
  textbooks?: string[];
  expected_minutes?: number | null;
  review_status?: ReviewStatus;
}

export interface UpdateKnowledgePointInput {
  name?: string;
  name_en?: string | null;
  subject_id?: string | null;
  academic_level?: string | null;
  difficulty?: number | null;
  definition?: string | null;
  formula_latex?: string | null;
  variables?: unknown;
  units?: unknown;
  derivation?: string | null;
  proof?: string | null;
  example?: string | null;
  exercise?: string | null;
  application?: string | null;
  prerequisites?: string[];
  next_knowledge?: string[];
  cross_discipline?: string[];
  common_mistakes?: string | null;
  references?: string[];
  rigorous_definition?: string | null;
  conditions?: string | null;
  physics_meaning?: string | null;
  chemistry_meaning?: string | null;
  dimension?: string | null;
  textbooks?: string[];
  expected_minutes?: number | null;
  review_status?: ReviewStatus;
}

export function createCourse(db: Database, input: CreateCourseInput): Course {
  const now = nowIso();
  const course: Course = {
    id: newId(),
    subject_id: input.subject_id ?? null,
    title: input.title.trim(),
    description: input.description ?? null,
    academic_level: (input.academic_level as Course['academic_level']) ?? null,
    status: 'ACTIVE',
    content_coverage: 0,
    review_status: input.review_status ?? 'DRAFT',
    category: input.category ?? null,
    kind: input.kind ?? 'USER',
    objectives: input.objectives ?? null,
    prerequisites_json: input.prerequisites?.length ? JSON.stringify(input.prerequisites) : null,
    estimated_hours: input.estimated_hours ?? null,
    difficulty: input.difficulty ?? null,
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO courses
      (id, subject_id, title, description, academic_level, status, content_coverage, review_status,
       category, kind, objectives, prerequisites_json, estimated_hours, difficulty, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    course.id,
    course.subject_id,
    course.title,
    course.description,
    course.academic_level,
    course.status,
    course.content_coverage,
    course.review_status,
    course.category,
    course.kind,
    course.objectives,
    course.prerequisites_json,
    course.estimated_hours,
    course.difficulty,
    course.created_at,
    course.updated_at
  );
  return course;
}

export function listCourses(db: Database): Course[] {
  return rows<Course>(db, `SELECT * FROM courses ORDER BY created_at DESC`);
}

export function getCourse(db: Database, id: string): Course | undefined {
  return row<Course>(db, `SELECT * FROM courses WHERE id = ?`, id);
}

export function getCourseDetail(db: Database, id: string): CourseDetail | undefined {
  const course = getCourse(db, id);
  if (!course) return undefined;
  const subject = course.subject_id
    ? row<{ id: string; code: string; name: string; name_en: string | null }>(
        db,
        `SELECT id, code, name, name_en FROM subjects WHERE id = ?`,
        course.subject_id
      ) ?? null
    : null;
  const chapters = rows<Chapter>(
    db,
    `SELECT * FROM chapters WHERE course_id = ? ORDER BY position ASC, created_at ASC`,
    id
  );
  const knowledge_points = rows<KnowledgePoint>(
    db,
    `SELECT * FROM knowledge_points WHERE course_id = ? ORDER BY created_at ASC`,
    id
  );

  // Resolve prerequisite course ids -> {id, title, subject_code}.
  const prereqIds: string[] = course.prerequisites_json
    ? parseJson<string[]>(course.prerequisites_json, [])
    : [];
  const prerequisites = prereqIds.length
    ? rows<{ id: string; title: string; subject_code: string | null }>(
        db,
        `SELECT c.id, c.title, s.code AS subject_code
         FROM courses c LEFT JOIN subjects s ON s.id = c.subject_id
         WHERE c.id IN (${prereqIds.map(() => '?').join(',')})`,
        ...prereqIds
      )
    : [];

  return { ...course, subject, chapters, knowledge_points, prerequisites, textbooks: getTextbooksForCourse(db, course.title) };
}

export function getChapter(db: Database, id: string): Chapter | undefined {
  return row<Chapter>(db, `SELECT * FROM chapters WHERE id = ?`, id);
}

export function addChapter(db: Database, courseId: string, input: CreateChapterInput): Chapter {
  const now = nowIso();
  const position =
    input.position ??
    (() => {
      const r = row<{ m: number }>(
        db,
        `SELECT COALESCE(MAX(position), 0) + 1 AS m FROM chapters WHERE course_id = ?`,
        courseId
      );
      return r?.m ?? 1;
    })();
  const chapter: Chapter = {
    id: newId(),
    course_id: courseId,
    title: input.title.trim(),
    position,
    created_at: now,
    updated_at: now,
  };
  run(
    db,
    `INSERT INTO chapters (id, course_id, title, position, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    chapter.id,
    chapter.course_id,
    chapter.title,
    chapter.position,
    chapter.created_at,
    chapter.updated_at
  );
  run(db, `UPDATE courses SET updated_at = ?, version = version + 1 WHERE id = ?`, now, courseId);
  return chapter;
}

export function addKnowledgePoint(
  db: Database,
  courseId: string,
  input: CreateKnowledgePointInput
): KnowledgePoint {
  const now = nowIso();
  const kp: KnowledgePoint = {
    id: newId(),
    course_id: courseId,
    chapter_id: input.chapter_id ?? null,
    name: input.name.trim(),
    name_en: input.name_en ?? null,
    subject_id: input.subject_id ?? null,
    academic_level: (input.academic_level as KnowledgePoint['academic_level']) ?? null,
    difficulty: input.difficulty ?? null,
    definition: input.definition ?? null,
    formula_latex: input.formula_latex ?? null,
    variables_json: input.variables != null ? JSON.stringify(input.variables) : null,
    units_json: input.units != null ? JSON.stringify(input.units) : null,
    derivation: input.derivation ?? null,
    proof: input.proof ?? null,
    example: input.example ?? null,
    exercise: input.exercise ?? null,
    application: input.application ?? null,
    prerequisites_json: input.prerequisites?.length ? JSON.stringify(input.prerequisites) : null,
    next_knowledge_json: input.next_knowledge?.length ? JSON.stringify(input.next_knowledge) : null,
    cross_discipline_json: input.cross_discipline?.length
      ? JSON.stringify(input.cross_discipline)
      : null,
    common_mistakes: input.common_mistakes ?? null,
    references_json: input.references?.length ? JSON.stringify(input.references) : null,
    rigorous_definition: input.rigorous_definition ?? null,
    conditions: input.conditions ?? null,
    physics_meaning: input.physics_meaning ?? null,
    chemistry_meaning: input.chemistry_meaning ?? null,
    dimension: input.dimension ?? null,
    textbooks_json: input.textbooks?.length ? JSON.stringify(input.textbooks) : null,
    expected_minutes: input.expected_minutes ?? null,
    content_version: 1,
    review_status: input.review_status ?? 'DRAFT',
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO knowledge_points
      (id, course_id, chapter_id, name, name_en, subject_id, academic_level, difficulty,
       definition, formula_latex, variables_json, units_json, derivation, proof, example,
       exercise, application, prerequisites_json, next_knowledge_json, cross_discipline_json,
       common_mistakes, references_json, rigorous_definition, conditions, physics_meaning,
       chemistry_meaning, dimension, textbooks_json, expected_minutes, content_version,
       review_status, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    kp.id,
    kp.course_id,
    kp.chapter_id,
    kp.name,
    kp.name_en,
    kp.subject_id,
    kp.academic_level,
    kp.difficulty,
    kp.definition,
    kp.formula_latex,
    kp.variables_json,
    kp.units_json,
    kp.derivation,
    kp.proof,
    kp.example,
    kp.exercise,
    kp.application,
    kp.prerequisites_json,
    kp.next_knowledge_json,
    kp.cross_discipline_json,
    kp.common_mistakes,
    kp.references_json,
    kp.rigorous_definition,
    kp.conditions,
    kp.physics_meaning,
    kp.chemistry_meaning,
    kp.dimension,
    kp.textbooks_json,
    kp.expected_minutes,
    kp.content_version,
    kp.review_status,
    kp.created_at,
    kp.updated_at
  );
  run(db, `UPDATE courses SET updated_at = ?, version = version + 1 WHERE id = ?`, now, courseId);
  return kp;
}

export function getKnowledgePoint(db: Database, id: string): KnowledgePoint | undefined {
  return row<KnowledgePoint>(db, `SELECT * FROM knowledge_points WHERE id = ?`, id);
}

export function listKnowledgePoints(db: Database): KnowledgePoint[] {
  return rows<KnowledgePoint>(db, `SELECT * FROM knowledge_points ORDER BY created_at DESC`);
}

export function countKnowledgePoints(db: Database): number {
  const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM knowledge_points`);
  return r?.n ?? 0;
}

export function countCourses(db: Database): number {
  const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM courses`);
  return r?.n ?? 0;
}

export function updateCourse(db: Database, id: string, input: UpdateCourseInput): Course | undefined {
  const existing = getCourse(db, id);
  if (!existing) return undefined;
  const now = nowIso();

  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };

  if (input.title !== undefined) add('title', input.title.trim());
  if (input.description !== undefined) add('description', input.description);
  if (input.subject_id !== undefined) add('subject_id', input.subject_id);
  if (input.academic_level !== undefined) add('academic_level', input.academic_level);
  if (input.category !== undefined) add('category', input.category);
  if (input.objectives !== undefined) add('objectives', input.objectives);
  if (input.prerequisites !== undefined)
    add('prerequisites_json', input.prerequisites.length ? JSON.stringify(input.prerequisites) : null);
  if (input.estimated_hours !== undefined) add('estimated_hours', input.estimated_hours);
  if (input.difficulty !== undefined) add('difficulty', input.difficulty);
  if (input.status !== undefined) add('status', input.status);
  if (input.review_status !== undefined) add('review_status', input.review_status);

  if (sets.length === 0) return getCourse(db, id);

  add('updated_at', now);
  sets.push(`version = version + 1`);
  run(db, `UPDATE courses SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  return getCourse(db, id);
}

export function updateKnowledgePoint(
  db: Database,
  id: string,
  input: UpdateKnowledgePointInput
): KnowledgePoint | undefined {
  const existing = getKnowledgePoint(db, id);
  if (!existing) return undefined;
  const now = nowIso();

  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };

  if (input.name !== undefined) add('name', input.name.trim());
  if (input.name_en !== undefined) add('name_en', input.name_en);
  if (input.subject_id !== undefined) add('subject_id', input.subject_id);
  if (input.academic_level !== undefined) add('academic_level', input.academic_level);
  if (input.difficulty !== undefined) add('difficulty', input.difficulty);
  if (input.definition !== undefined) add('definition', input.definition);
  if (input.formula_latex !== undefined) add('formula_latex', input.formula_latex);
  if (input.variables !== undefined) add('variables_json', input.variables == null ? null : JSON.stringify(input.variables));
  if (input.units !== undefined) add('units_json', input.units == null ? null : JSON.stringify(input.units));
  if (input.derivation !== undefined) add('derivation', input.derivation);
  if (input.proof !== undefined) add('proof', input.proof);
  if (input.example !== undefined) add('example', input.example);
  if (input.exercise !== undefined) add('exercise', input.exercise);
  if (input.application !== undefined) add('application', input.application);
  if (input.prerequisites !== undefined)
    add('prerequisites_json', input.prerequisites.length ? JSON.stringify(input.prerequisites) : null);
  if (input.next_knowledge !== undefined)
    add('next_knowledge_json', input.next_knowledge.length ? JSON.stringify(input.next_knowledge) : null);
  if (input.cross_discipline !== undefined)
    add('cross_discipline_json', input.cross_discipline.length ? JSON.stringify(input.cross_discipline) : null);
  if (input.common_mistakes !== undefined) add('common_mistakes', input.common_mistakes);
  if (input.references !== undefined)
    add('references_json', input.references.length ? JSON.stringify(input.references) : null);
  if (input.rigorous_definition !== undefined) add('rigorous_definition', input.rigorous_definition);
  if (input.conditions !== undefined) add('conditions', input.conditions);
  if (input.physics_meaning !== undefined) add('physics_meaning', input.physics_meaning);
  if (input.chemistry_meaning !== undefined) add('chemistry_meaning', input.chemistry_meaning);
  if (input.dimension !== undefined) add('dimension', input.dimension);
  if (input.textbooks !== undefined)
    add('textbooks_json', input.textbooks.length ? JSON.stringify(input.textbooks) : null);
  if (input.expected_minutes !== undefined) add('expected_minutes', input.expected_minutes);
  if (input.review_status !== undefined) add('review_status', input.review_status);

  if (sets.length === 0) return getKnowledgePoint(db, id);

  add('updated_at', now);
  sets.push(`version = version + 1`);
  run(db, `UPDATE knowledge_points SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  return getKnowledgePoint(db, id);
}

export interface CourseFilters {
  subject_id?: string;
  academic_level?: string;
  category?: string;
  kind?: CourseKind;
  q?: string;
}

export function listCoursesWithFilters(db: Database, filters: CourseFilters = {}): Course[] {
  const where: string[] = [];
  const params: SqlInput[] = [];
  if (filters.subject_id) {
    where.push('subject_id = ?');
    params.push(filters.subject_id);
  }
  if (filters.academic_level) {
    where.push('academic_level = ?');
    params.push(filters.academic_level);
  }
  if (filters.category) {
    where.push('category = ?');
    params.push(filters.category);
  }
  if (filters.kind) {
    where.push('kind = ?');
    params.push(filters.kind);
  }
  if (filters.q) {
    where.push('title LIKE ?');
    params.push(`%${filters.q}%`);
  }
  const sql = `SELECT * FROM courses ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY title ASC`;
  return rows<Course>(db, sql, ...params);
}

export function searchCourses(db: Database, q: string, limit = 50): Course[] {
  const like = `%${q}%`;
  return rows<Course>(
    db,
    `SELECT * FROM courses WHERE title LIKE ? OR description LIKE ? ORDER BY title ASC LIMIT ?`,
    like,
    like,
    limit
  );
}

export function searchKnowledgePoints(db: Database, q: string, limit = 50): KnowledgePoint[] {
  const like = `%${q}%`;
  return rows<KnowledgePoint>(
    db,
    `SELECT * FROM knowledge_points
     WHERE name LIKE ? OR name_en LIKE ? OR definition LIKE ?
     ORDER BY name ASC LIMIT ?`,
    like,
    like,
    like,
    limit
  );
}

export function searchAll(db: Database, q: string): SearchResult {
  return {
    courses: searchCourses(db, q),
    knowledge_points: searchKnowledgePoints(db, q),
  };
}

export function getCurriculumTree(db: Database): CurriculumSubjectNode[] {
  const courses = rows<Course>(db, `SELECT * FROM courses WHERE kind = 'CURRICULUM' ORDER BY title ASC`);
  const subjects = rows<Subject>(db, `SELECT * FROM subjects ORDER BY code ASC`);

  return subjects
    .map((subject) => {
      const own = courses.filter((c) => c.subject_id === subject.id);
      if (own.length === 0) return null;
      const categories = new Map<string, Course[]>();
      for (const c of own) {
        const key = c.category ?? '未分类';
        if (!categories.has(key)) categories.set(key, []);
        categories.get(key)!.push(c);
      }
      const categoryNodes: CurriculumCategory[] = [...categories.entries()].map(([category, list]) => ({
        category,
        academic_level: list[0]?.academic_level ?? null,
        courses: list,
      }));
      return { subject, categories: categoryNodes } as CurriculumSubjectNode;
    })
    .filter((n): n is CurriculumSubjectNode => n !== null);
}
