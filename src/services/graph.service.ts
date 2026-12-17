import type { Database } from '../db/database.js';
import { listCourses, listKnowledgePoints } from '../repos/course.repo.js';
import {
  createEdge,
  getDependentClosure,
  getPrerequisiteClosure,
  listCrossDisciplinaryEdges,
  listEdges,
  listNeighborEdges,
  resolveNode,
} from '../repos/graph.repo.js';
import { parseJson } from '../lib/util.js';
import type {
  GraphEdge,
  GraphNeighbor,
  GraphNodeDetail,
  GraphNodeRef,
  GraphNodeType,
  GraphPathStep,
  RelationType,
} from '../models/types.js';

interface CrossLink {
  from: string;
  to: string;
  rel: RelationType;
  explain: string;
}

// 跨学科联系（来源：Master Prompt PART 3 示例，真实标准关系）。
const CROSS_LINKS: CrossLink[] = [
  { from: '向量空间', to: '量子力学', rel: 'APPLIED_IN', explain: '线性代数为量子力学提供希尔伯特空间（态空间）的数学基础。' },
  { from: '量子力学', to: '量子化学', rel: 'APPLIED_IN', explain: '量子力学是量子化学的理论基础。' },
  { from: '偏微分方程', to: '电动力学', rel: 'APPLIED_IN', explain: '偏微分方程是电动力学（麦克斯韦方程组）的核心数学工具。' },
  { from: '电动力学', to: '量子力学', rel: 'RELATED_TO', explain: '电动力学与量子理论相互关联（如量子电动力学）。' },
  { from: '概率论', to: '统计物理', rel: 'APPLIED_IN', explain: '概率论为统计物理提供系综与分布的方法。' },
  { from: '统计物理', to: '物理化学', rel: 'APPLIED_IN', explain: '统计物理为化学热力学/物理化学提供系综方法。' },
  { from: '数值分析', to: '计算物理', rel: 'APPLIED_IN', explain: '数值分析是计算物理的数值方法基础。' },
  { from: '计算物理', to: '计算化学', rel: 'RELATED_TO', explain: '计算物理与计算化学共享数值与模拟方法。' },
  { from: '李群与李代数', to: '量子化学', rel: 'APPLIED_IN', explain: '群论/对称性用于分子轨道理论与结构化学。' },
  { from: '调和分析', to: '光学', rel: 'APPLIED_IN', explain: '傅里叶分析是光学（衍射、成像）的核心数学工具。' },
  { from: '光学', to: '光谱学', rel: 'APPLIED_IN', explain: '光学原理是光谱分析的基础。' },
  { from: '优化理论', to: '密度泛函理论', rel: 'APPLIED_IN', explain: '优化理论支撑密度泛函理论的变分优化。' },
  { from: '密度泛函理论', to: '材料化学', rel: 'APPLIED_IN', explain: '密度泛函理论用于材料设计与性质预测。' },
  { from: '非线性动力学', to: '反应动力学', rel: 'APPLIED_IN', explain: '动力系统方法用于化学反应动力学分析。' },
  { from: '微分几何', to: '广义相对论', rel: 'APPLIED_IN', explain: '微分几何是广义相对论的数学语言。' },
];

export interface BuildGraphReport {
  created: number;
  missing: string[];
}

/** Idempotently materialize graph edges from structural FKs, prerequisites, and cross-links. */
export function buildGraph(db: Database): BuildGraphReport {
  let created = 0;
  const missing: string[] = [];

  const courses = listCourses(db);
  const kps = listKnowledgePoints(db);

  // PART_OF: course -> subject
  for (const c of courses) {
    if (c.subject_id) {
      if (
        createEdge(db, {
          source_type: 'course',
          source_id: c.id,
          target_type: 'subject',
          target_id: c.subject_id,
          relation_type: 'PART_OF',
          explanation: '属于该学科',
          confidence: 'HIGH',
          evidence: 'course.subject_id',
        })
      ) {
        created++;
      }
    }
  }

  // PART_OF: knowledge_point -> course
  for (const kp of kps) {
    if (
      createEdge(db, {
        source_type: 'knowledge_point',
        source_id: kp.id,
        target_type: 'course',
        target_id: kp.course_id,
        relation_type: 'PART_OF',
        explanation: '属于该课程',
        confidence: 'HIGH',
        evidence: 'knowledge_point.course_id',
      })
    ) {
      created++;
    }
  }

  // PREREQUISITE_OF: from course.prerequisites_json (source=prereq -> target=dependent).
  for (const c of courses) {
    const prereqs = c.prerequisites_json ? parseJson<string[]>(c.prerequisites_json, []) : [];
    for (const pid of prereqs) {
      if (
        createEdge(db, {
          source_type: 'course',
          source_id: pid,
          target_type: 'course',
          target_id: c.id,
          relation_type: 'PREREQUISITE_OF',
          explanation: '先修课程',
          confidence: 'HIGH',
          evidence: 'curriculum prerequisite',
        })
      ) {
        created++;
      }
    }
  }

  // Cross-disciplinary links.
  const nameToId = new Map<string, string>();
  for (const c of courses) nameToId.set(c.title, c.id);
  for (const link of CROSS_LINKS) {
    const fromId = nameToId.get(link.from);
    const toId = nameToId.get(link.to);
    if (!fromId || !toId) {
      missing.push(`${link.from} -> ${link.to}`);
      continue;
    }
    if (
      createEdge(db, {
        source_type: 'course',
        source_id: fromId,
        target_type: 'course',
        target_id: toId,
        relation_type: link.rel,
        explanation: link.explain,
        confidence: 'HIGH',
        evidence: 'ScienceOS curriculum cross-links (PART 3)',
        verification_status: 'PENDING_REVIEW',
      })
    ) {
      created++;
    }
  }

  return { created, missing };
}

export function getNodeDetail(db: Database, type: GraphNodeType, id: string): GraphNodeDetail | undefined {
  const node = resolveNode(db, type, id);
  if (!node) return undefined;

  const edges = listNeighborEdges(db, type, id);
  const neighbors: GraphNeighbor[] = [];
  for (const edge of edges) {
    const isSource = edge.source_type === type && edge.source_id === id;
    const otherType = isSource ? edge.target_type : edge.source_type;
    const otherId = isSource ? edge.target_id : edge.source_id;
    const neighbor = resolveNode(db, otherType, otherId);
    if (!neighbor) continue;
    neighbors.push({
      edge,
      neighbor,
      direction: isSource ? 'out' : 'in',
    });
  }

  return { node, neighbors, mastery: null };
}

/** Learning path: prerequisite closure topologically sorted (foundations first, target last). */
export function getLearningPath(db: Database, targetCourseId: string): GraphPathStep[] {
  const target = resolveNode(db, 'course', targetCourseId);
  if (!target) return [];

  const closure = getPrerequisiteClosure(db, targetCourseId);
  const ids = new Set<string>([targetCourseId, ...closure.map((c) => c.id)]);

  // Depth = distance from target (0 = target, 1 = direct prereq, ...).
  const depthOf = new Map<string, number>();
  depthOf.set(targetCourseId, 0);
  for (const c of closure) {
    const prev = depthOf.get(c.id);
    if (prev === undefined || c.depth < prev) depthOf.set(c.id, c.depth);
  }

  // Build the subgraph over closure nodes (prereq -> dependent).
  const allEdges = listEdges(db, { relation_type: 'PREREQUISITE_OF' });
  const inClosure = allEdges.filter(
    (e) =>
      e.source_type === 'course' &&
      e.target_type === 'course' &&
      ids.has(e.source_id) &&
      ids.has(e.target_id)
  );

  const indegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const id of ids) indegree.set(id, 0);
  for (const e of inClosure) {
    indegree.set(e.target_id, (indegree.get(e.target_id) ?? 0) + 1);
    if (!adj.has(e.source_id)) adj.set(e.source_id, []);
    adj.get(e.source_id)!.push(e.target_id);
  }

  // Name map for deterministic ordering.
  const nameOf = new Map<string, string>();
  for (const id of ids) {
    const n = resolveNode(db, 'course', id);
    nameOf.set(id, n?.name ?? id);
  }

  const queue = [...ids].filter((id) => (indegree.get(id) ?? 0) === 0);
  const order: string[] = [];
  while (queue.length > 0) {
    queue.sort((a, b) => nameOf.get(a)!.localeCompare(nameOf.get(b)!, 'zh'));
    const cur = queue.shift()!;
    order.push(cur);
    for (const next of adj.get(cur) ?? []) {
      const d = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }

  // Any remaining nodes (cycles) appended at the end so nothing is silently dropped.
  for (const id of ids) {
    if (!order.includes(id)) order.push(id);
  }

  const steps: GraphPathStep[] = [];
  for (const id of order) {
    const course = resolveNode(db, 'course', id);
    if (course) steps.push({ course, depth: depthOf.get(id) ?? 0 });
  }
  return steps;
}

export function getPrerequisiteSteps(db: Database, courseId: string): GraphPathStep[] {
  const closure = getPrerequisiteClosure(db, courseId);
  return closure
    .map((c) => ({ course: resolveNode(db, 'course', c.id)!, depth: c.depth }))
    .filter((s) => s.course)
    .sort((a, b) => a.depth - b.depth || a.course.name.localeCompare(b.course.name, 'zh'));
}

export function getNextSteps(db: Database, courseId: string): GraphPathStep[] {
  const closure = getDependentClosure(db, courseId);
  return closure
    .map((c) => ({ course: resolveNode(db, 'course', c.id)!, depth: c.depth }))
    .filter((s) => s.course)
    .sort((a, b) => a.depth - b.depth || a.course.name.localeCompare(b.course.name, 'zh'));
}

export function getCrossDisciplinary(db: Database): GraphEdge[] {
  return listCrossDisciplinaryEdges(db);
}
