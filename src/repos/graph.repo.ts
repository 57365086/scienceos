import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type {
  Confidence,
  GraphEdge,
  GraphNodeRef,
  GraphNodeType,
  RelationType,
  ReviewStatus,
} from '../models/types.js';

export interface CreateEdgeInput {
  source_type: GraphNodeType;
  source_id: string;
  target_type: GraphNodeType;
  target_id: string;
  relation_type: RelationType;
  explanation?: string | null;
  confidence?: Confidence;
  evidence?: string | null;
  verification_status?: ReviewStatus;
}

export function edgeExists(
  db: Database,
  source_type: GraphNodeType,
  source_id: string,
  target_type: GraphNodeType,
  target_id: string,
  relation_type: RelationType
): boolean {
  const r = row<{ id: string }>(
    db,
    `SELECT id FROM graph_edges
     WHERE source_type = ? AND source_id = ? AND target_type = ? AND target_id = ? AND relation_type = ?
     LIMIT 1`,
    source_type,
    source_id,
    target_type,
    target_id,
    relation_type
  );
  return !!r;
}

export function createEdge(db: Database, input: CreateEdgeInput): GraphEdge | null {
  if (input.source_id === input.target_id && input.source_type === input.target_type) {
    return null; // no self-loops
  }
  if (edgeExists(db, input.source_type, input.source_id, input.target_type, input.target_id, input.relation_type)) {
    return null; // idempotent
  }
  const now = nowIso();
  const edge: GraphEdge = {
    id: newId(),
    source_type: input.source_type,
    source_id: input.source_id,
    target_type: input.target_type,
    target_id: input.target_id,
    relation_type: input.relation_type,
    explanation: input.explanation ?? null,
    confidence: input.confidence ?? 'MEDIUM',
    evidence: input.evidence ?? null,
    verification_status: input.verification_status ?? 'DRAFT',
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO graph_edges
      (id, source_type, source_id, target_type, target_id, relation_type, explanation,
       confidence, evidence, verification_status, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    edge.id,
    edge.source_type,
    edge.source_id,
    edge.target_type,
    edge.target_id,
    edge.relation_type,
    edge.explanation,
    edge.confidence,
    edge.evidence,
    edge.verification_status,
    edge.created_at,
    edge.updated_at
  );
  return edge;
}

export function getEdge(db: Database, id: string): GraphEdge | undefined {
  return row<GraphEdge>(db, `SELECT * FROM graph_edges WHERE id = ?`, id);
}

export function deleteEdge(db: Database, id: string): boolean {
  const r = run(db, `DELETE FROM graph_edges WHERE id = ?`, id);
  return r.changes > 0;
}

export function listEdges(db: Database, filters: { relation_type?: RelationType } = {}): GraphEdge[] {
  if (filters.relation_type) {
    return rows<GraphEdge>(db, `SELECT * FROM graph_edges WHERE relation_type = ? ORDER BY created_at ASC`, filters.relation_type);
  }
  return rows<GraphEdge>(db, `SELECT * FROM graph_edges ORDER BY relation_type, created_at ASC`);
}

export function listNeighborEdges(db: Database, type: GraphNodeType, id: string): GraphEdge[] {
  return rows<GraphEdge>(
    db,
    `SELECT * FROM graph_edges
     WHERE (source_type = ? AND source_id = ?) OR (target_type = ? AND target_id = ?)
     ORDER BY relation_type, created_at ASC`,
    type,
    id,
    type,
    id
  );
}

export function countEdges(db: Database): number {
  const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM graph_edges`);
  return r?.n ?? 0;
}

export function countEdgesByRelation(db: Database, relation_type: RelationType): number {
  const r = row<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM graph_edges WHERE relation_type = ?`,
    relation_type
  );
  return r?.n ?? 0;
}

export function listCrossDisciplinaryEdges(db: Database): GraphEdge[] {
  // Edges whose two ends belong to different subjects.
  return rows<GraphEdge>(
    db,
    `SELECT e.* FROM graph_edges e
     JOIN courses sc ON sc.id = e.source_id AND e.source_type = 'course'
     JOIN courses tc ON tc.id = e.target_id AND e.target_type = 'course'
     WHERE sc.subject_id IS NOT NULL AND tc.subject_id IS NOT NULL AND sc.subject_id != tc.subject_id
     ORDER BY e.relation_type, e.created_at ASC`
  );
}

/** Upstream prerequisite closure for a course (courses that must be learned first). */
export function getPrerequisiteClosure(db: Database, courseId: string): { id: string; depth: number }[] {
  return rows<{ id: string; depth: number }>(
    db,
    `WITH RECURSIVE c(id, depth, path) AS (
       SELECT source_id, 1, ',' || source_id || ','
         FROM graph_edges
         WHERE relation_type = 'PREREQUISITE_OF' AND target_type = 'course' AND target_id = ?
       UNION ALL
       SELECT e.source_id, c.depth + 1, c.path || e.source_id || ','
         FROM graph_edges e JOIN c ON e.target_id = c.id
         WHERE e.relation_type = 'PREREQUISITE_OF' AND e.target_type = 'course'
           AND c.depth < 64 AND instr(c.path, ',' || e.source_id || ',') = 0
     )
     SELECT id, MIN(depth) AS depth FROM c GROUP BY id`,
    courseId
  );
}

/** Downstream closure: courses that depend on this course (must be learned after). */
export function getDependentClosure(db: Database, courseId: string): { id: string; depth: number }[] {
  return rows<{ id: string; depth: number }>(
    db,
    `WITH RECURSIVE c(id, depth, path) AS (
       SELECT target_id, 1, ',' || target_id || ','
         FROM graph_edges
         WHERE relation_type = 'PREREQUISITE_OF' AND source_type = 'course' AND source_id = ?
       UNION ALL
       SELECT e.target_id, c.depth + 1, c.path || e.target_id || ','
         FROM graph_edges e JOIN c ON e.source_id = c.id
         WHERE e.relation_type = 'PREREQUISITE_OF' AND e.source_type = 'course'
           AND c.depth < 64 AND instr(c.path, ',' || e.target_id || ',') = 0
     )
     SELECT id, MIN(depth) AS depth FROM c GROUP BY id`,
    courseId
  );
}

/** Resolve any graph node reference into a displayable descriptor. */
export function resolveNode(db: Database, type: GraphNodeType, id: string): GraphNodeRef | undefined {
  if (type === 'subject') {
    const r = row<{ id: string; name: string; code: string; name_en: string | null }>(
      db,
      `SELECT id, name, code, name_en FROM subjects WHERE id = ?`,
      id
    );
    if (!r) return undefined;
    return { type, id: r.id, name: r.name, subject_code: r.code, subject_name: r.name, academic_level: null };
  }
  if (type === 'course') {
    const r = row<{ id: string; title: string; academic_level: string | null; subject_id: string | null }>(
      db,
      `SELECT id, title, academic_level, subject_id FROM courses WHERE id = ?`,
      id
    );
    if (!r) return undefined;
    const subject = r.subject_id
      ? row<{ code: string; name: string }>(db, `SELECT code, name FROM subjects WHERE id = ?`, r.subject_id)
      : undefined;
    return {
      type,
      id: r.id,
      name: r.title,
      subject_code: subject?.code ?? null,
      subject_name: subject?.name ?? null,
      academic_level: (r.academic_level as GraphNodeRef['academic_level']) ?? null,
    };
  }
  if (type === 'knowledge_point') {
    const r = row<{ id: string; name: string; academic_level: string | null; course_id: string }>(
      db,
      `SELECT id, name, academic_level, course_id FROM knowledge_points WHERE id = ?`,
      id
    );
    if (!r) return undefined;
    const c = row<{ subject_id: string | null }>(db, `SELECT subject_id FROM courses WHERE id = ?`, r.course_id);
    const subject = c?.subject_id
      ? row<{ code: string; name: string }>(db, `SELECT code, name FROM subjects WHERE id = ?`, c.subject_id)
      : undefined;
    return {
      type,
      id: r.id,
      name: r.name,
      subject_code: subject?.code ?? null,
      subject_name: subject?.name ?? null,
      academic_level: (r.academic_level as GraphNodeRef['academic_level']) ?? null,
    };
  }
  return undefined;
}

export function countNodes(db: Database): { subjects: number; courses: number; knowledge_points: number } {
  const subjects = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM subjects`)?.n ?? 0;
  const courses = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM courses`)?.n ?? 0;
  const knowledge_points = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM knowledge_points`)?.n ?? 0;
  return { subjects, courses, knowledge_points };
}

export function listCourseIds(db: Database): string[] {
  return rows<{ id: string }>(db, `SELECT id FROM courses`).map((r) => r.id);
}
