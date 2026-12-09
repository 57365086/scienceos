import type { Database } from '../db/database.js';
import { getCourse, getKnowledgePoint } from '../repos/course.repo.js';
import {
  getDependentClosure,
  getPrerequisiteClosure,
  listCrossDisciplinaryEdges,
  resolveNode,
} from '../repos/graph.repo.js';
import { analyzeContent } from './analysis.service.js';
import type {
  TutorContextCourse,
  TutorContextKnowledgePoint,
  TutorCrossLink,
} from '../models/types.js';

export interface RagContext {
  knowledge_points: TutorContextKnowledgePoint[];
  courses: TutorContextCourse[];
  cross_links: TutorCrossLink[];
}

/**
 * RAG retrieval: find curriculum terms that appear in the query (deterministic,
 * longest-first + span dedup via analyzeContent), then enrich each matched course
 * with its direct prerequisites, dependents, and cross-disciplinary links.
 */
export function retrieveContext(db: Database, query: string, courseId?: string): RagContext {
  const { matches } = analyzeContent(db, {
    title: query,
    description: null,
    pageTitles: [],
    userText: null,
  });

  const knowledge_points: TutorContextKnowledgePoint[] = matches
    .filter((m) => m.matched_type === 'knowledge_point' && m.matched_id)
    .map((m) => {
      const kp = getKnowledgePoint(db, m.matched_id!);
      return {
        id: m.matched_id!,
        name: m.matched_name,
        definition: kp?.definition ?? null,
        formula_latex: kp?.formula_latex ?? null,
        course_name: kp?.course_id ? getCourse(db, kp.course_id)?.title ?? null : null,
      };
    });

  const courseIds = new Set<string>();
  const courses: TutorContextCourse[] = [];
  const addCourse = (id: string) => {
    if (courseIds.has(id)) return;
    const c = getCourse(db, id);
    if (!c) return;
    courseIds.add(id);
    const prereqNames = getPrerequisiteClosure(db, id)
      .filter((x) => x.depth === 1)
      .map((x) => resolveNode(db, 'course', x.id)?.name ?? x.id);
    const nextNames = getDependentClosure(db, id)
      .filter((x) => x.depth === 1)
      .map((x) => resolveNode(db, 'course', x.id)?.name ?? x.id);
    const ref = resolveNode(db, 'course', id);
    courses.push({
      id,
      name: c.title,
      subject_code: ref?.subject_code ?? null,
      academic_level: c.academic_level,
      category: c.category,
      prerequisites: prereqNames,
      next_knowledge: nextNames,
    });
  };

  for (const m of matches) {
    if (m.matched_type === 'course' && m.matched_id) addCourse(m.matched_id);
  }
  if (courseId) addCourse(courseId);

  const cross_links: TutorCrossLink[] = listCrossDisciplinaryEdges(db)
    .filter((e) => courseIds.has(e.source_id) || courseIds.has(e.target_id))
    .map((e) => ({
      source_name: resolveNode(db, 'course', e.source_id)?.name ?? e.source_id,
      target_name: resolveNode(db, 'course', e.target_id)?.name ?? e.target_id,
      relation_type: e.relation_type,
      explanation: e.explanation,
    }));

  return { knowledge_points, courses, cross_links };
}
