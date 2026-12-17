import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import {
  countEdges,
  countEdgesByRelation,
  countNodes,
  createEdge,
  deleteEdge,
  listCrossDisciplinaryEdges,
  listEdges,
  getPrerequisiteClosure,
  resolveNode,
} from '../repos/graph.repo.js';
import {
  getCrossDisciplinary,
  getLearningPath,
  getNextSteps,
  getNodeDetail,
  getPrerequisiteSteps,
} from '../services/graph.service.js';
import { ApiError } from '../services/focus.service.js';
import type { GraphNodeType, RelationType } from '../models/types.js';
import type { RouteContext } from './courses.js';

const NODE_TYPES = new Set<GraphNodeType>(['subject', 'course', 'knowledge_point']);
const RELATION_TYPES = new Set<RelationType>([
  'PREREQUISITE_OF',
  'PART_OF',
  'DERIVED_FROM',
  'RELATED_TO',
  'APPLIED_IN',
  'USES_METHOD',
  'PROVES',
  'CONTRASTS_WITH',
  'EXPANDS_TO',
  'EXPERIMENTALLY_VERIFIED_BY',
  'RESEARCHED_IN',
  'EXPLAINED_BY',
  'TAUGHT_IN',
  'REFERENCED_BY',
]);

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

function nodeType(v: string): GraphNodeType {
  if (NODE_TYPES.has(v as GraphNodeType)) return v as GraphNodeType;
  throw new ApiError(400, `invalid node type: ${v}`);
}

export function graphRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/overview', (_req, res) => {
    const node_counts = countNodes(ctx.db);
    const cross = listCrossDisciplinaryEdges(ctx.db);
    res.json({
      node_counts,
      edge_counts: {
        total: countEdges(ctx.db),
        prerequisite: countEdgesByRelation(ctx.db, 'PREREQUISITE_OF'),
        part_of: countEdgesByRelation(ctx.db, 'PART_OF'),
        cross_disciplinary: cross.length,
      },
      cross_disciplinary_edges: cross,
    });
  });

  r.get(
    '/edges',
    wrap(ctx, (req, res) => {
      const relation = typeof req.query.relation_type === 'string' ? req.query.relation_type : undefined;
      res.json(listEdges(ctx.db, { relation_type: relation as RelationType | undefined }));
    })
  );

  r.post(
    '/edges',
    wrap(ctx, (req, res) => {
      const b = req.body ?? {};
      const source_type = nodeType(String(b.source_type ?? ''));
      const target_type = nodeType(String(b.target_type ?? ''));
      const relation_type = String(b.relation_type ?? '');
      if (!RELATION_TYPES.has(relation_type as RelationType)) {
        throw new ApiError(400, `invalid relation_type: ${relation_type}`);
      }
      if (typeof b.source_id !== 'string' || typeof b.target_id !== 'string') {
        throw new ApiError(400, 'source_id and target_id are required');
      }
      const sourceId = b.source_id.trim();
      const targetId = b.target_id.trim();
      if (!sourceId || !targetId) {
        throw new ApiError(400, 'source_id and target_id must be non-empty');
      }
      if (!resolveNode(ctx.db, source_type, sourceId)) {
        throw new ApiError(400, `source ${source_type} ${sourceId} not found`);
      }
      if (!resolveNode(ctx.db, target_type, targetId)) {
        throw new ApiError(400, `target ${target_type} ${targetId} not found`);
      }
      if (source_type === target_type && sourceId === targetId) {
        throw new ApiError(400, 'self-loop edges are not allowed');
      }
      if (
        relation_type === 'PREREQUISITE_OF' &&
        source_type === 'course' &&
        target_type === 'course' &&
        getPrerequisiteClosure(ctx.db, sourceId).some((c) => c.id === targetId)
      ) {
        throw new ApiError(400, 'prerequisite edge would create a cycle');
      }
      const edge = createEdge(ctx.db, {
        source_type,
        source_id: sourceId,
        target_type,
        target_id: targetId,
        relation_type: relation_type as RelationType,
        explanation: typeof b.explanation === 'string' ? b.explanation : null,
        confidence: b.confidence === 'HIGH' || b.confidence === 'LOW' ? b.confidence : 'MEDIUM',
        evidence: typeof b.evidence === 'string' ? b.evidence : null,
        verification_status: typeof b.verification_status === 'string' ? (b.verification_status as never) : undefined,
      });
      if (!edge) {
        res.status(200).json({ id: null, duplicated: true });
        return;
      }
      res.status(201).json(edge);
    })
  );

  r.delete('/edges/:id', (req, res) => {
    const ok = deleteEdge(ctx.db, req.params.id as string);
    if (!ok) return res.status(404).json({ error: 'edge not found' });
    res.status(204).end();
  });

  r.get(
    '/node/:type/:id',
    wrap(ctx, (req, res) => {
      const detail = getNodeDetail(ctx.db, nodeType(req.params.type as string), req.params.id as string);
      if (!detail) throw new ApiError(404, 'node not found');
      res.json(detail);
    })
  );

  r.get(
    '/prerequisites/:id',
    wrap(ctx, (req, res) => {
      res.json(getPrerequisiteSteps(ctx.db, req.params.id as string));
    })
  );

  r.get(
    '/next/:id',
    wrap(ctx, (req, res) => {
      res.json(getNextSteps(ctx.db, req.params.id as string));
    })
  );

  r.get(
    '/path/:id',
    wrap(ctx, (req, res) => {
      res.json(getLearningPath(ctx.db, req.params.id as string));
    })
  );

  r.get('/cross', (_req, res) => {
    res.json(getCrossDisciplinary(ctx.db));
  });

  return r;
}
