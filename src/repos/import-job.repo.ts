import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type {
  CourseContentAnalysis,
  CourseConceptExtraction,
  CourseImportJob,
  CourseImportLog,
  CourseKnowledgeMatch,
  CourseLearningPlan,
  ImportJobDetail,
  ImportJobStatus,
} from '../models/types.js';

const TERMINAL: ImportJobStatus[] = ['COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED'];

export function createImportJob(db: Database, externalCourseId: string): CourseImportJob {
  const now = nowIso();
  const job: CourseImportJob = {
    id: newId(),
    external_course_id: externalCourseId,
    status: 'PENDING',
    current_stage: null,
    error_message: null,
    progress: 0,
    result_json: null,
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO course_import_jobs (id, external_course_id, status, current_stage, error_message, progress, result_json, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,1)`,
    job.id,
    job.external_course_id,
    job.status,
    job.current_stage,
    job.error_message,
    job.progress,
    job.result_json,
    job.created_at,
    job.updated_at
  );
  return job;
}

export function getImportJob(db: Database, id: string): CourseImportJob | undefined {
  return row<CourseImportJob>(db, `SELECT * FROM course_import_jobs WHERE id = ?`, id);
}

export function listJobsByExternalCourse(db: Database, externalCourseId: string): CourseImportJob[] {
  return rows<CourseImportJob>(
    db,
    `SELECT * FROM course_import_jobs WHERE external_course_id = ? ORDER BY created_at DESC`,
    externalCourseId
  );
}

export function listAllJobs(db: Database): CourseImportJob[] {
  return rows<CourseImportJob>(db, `SELECT * FROM course_import_jobs ORDER BY created_at DESC`);
}

export function listJobsNotTerminal(db: Database): CourseImportJob[] {
  const placeholders = TERMINAL.map(() => '?').join(',');
  return rows<CourseImportJob>(
    db,
    `SELECT * FROM course_import_jobs WHERE status NOT IN (${placeholders}) ORDER BY created_at ASC`,
    ...(TERMINAL as SqlInput[])
  );
}

export interface ImportJobPatch {
  status?: ImportJobStatus;
  current_stage?: string | null;
  error_message?: string | null;
  progress?: number;
  result_json?: string | null;
}

export function updateImportJob(db: Database, id: string, patch: ImportJobPatch): void {
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  if (patch.status !== undefined) add('status', patch.status);
  if (patch.current_stage !== undefined) add('current_stage', patch.current_stage);
  if (patch.error_message !== undefined) add('error_message', patch.error_message);
  if (patch.progress !== undefined) add('progress', patch.progress);
  if (patch.result_json !== undefined) add('result_json', patch.result_json);
  if (sets.length === 0) return;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE course_import_jobs SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
}

export function addLog(db: Database, jobId: string, stage: string, message: string, level = 'INFO'): CourseImportLog {
  const log: CourseImportLog = {
    id: newId(),
    job_id: jobId,
    stage,
    message,
    level,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO course_import_logs (id, job_id, stage, message, level, created_at) VALUES (?,?,?,?,?,?)`,
    log.id,
    log.job_id,
    log.stage,
    log.message,
    log.level,
    log.created_at
  );
  return log;
}

export function addAnalysis(db: Database, jobId: string, source: string, snippet: string | null): CourseContentAnalysis {
  const a: CourseContentAnalysis = {
    id: newId(),
    job_id: jobId,
    source,
    snippet,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO course_content_analyses (id, job_id, source, snippet, created_at) VALUES (?,?,?,?,?)`,
    a.id,
    a.job_id,
    a.source,
    a.snippet,
    a.created_at
  );
  return a;
}

export function addExtraction(
  db: Database,
  jobId: string,
  analysisId: string | null,
  concept: string,
  evidence: string | null
): CourseConceptExtraction {
  const e: CourseConceptExtraction = {
    id: newId(),
    job_id: jobId,
    analysis_id: analysisId,
    concept,
    evidence,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO course_concept_extractions (id, job_id, analysis_id, concept, evidence, created_at) VALUES (?,?,?,?,?,?)`,
    e.id,
    e.job_id,
    e.analysis_id,
    e.concept,
    e.evidence,
    e.created_at
  );
  return e;
}

export function addKnowledgeMatch(
  db: Database,
  jobId: string,
  extractionId: string | null,
  matched_type: 'course' | 'knowledge_point',
  matched_id: string | null,
  matched_name: string,
  confidence: string,
  status = 'PENDING_REVIEW'
): CourseKnowledgeMatch {
  const now = nowIso();
  const m: CourseKnowledgeMatch = {
    id: newId(),
    job_id: jobId,
    extraction_id: extractionId,
    matched_type,
    matched_id,
    matched_name,
    confidence: confidence as CourseKnowledgeMatch['confidence'],
    status: status as CourseKnowledgeMatch['status'],
    created_at: now,
    updated_at: now,
  };
  run(
    db,
    `INSERT INTO course_knowledge_matches (id, job_id, extraction_id, matched_type, matched_id, matched_name, confidence, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    m.id,
    m.job_id,
    m.extraction_id,
    m.matched_type,
    m.matched_id,
    m.matched_name,
    m.confidence,
    m.status,
    m.created_at,
    m.updated_at
  );
  return m;
}

export function updateKnowledgeMatchStatus(db: Database, id: string, status: string): boolean {
  const r = run(
    db,
    `UPDATE course_knowledge_matches SET status = ?, updated_at = ? WHERE id = ?`,
    status,
    nowIso(),
    id
  );
  return r.changes > 0;
}

export function getKnowledgeMatch(db: Database, id: string): CourseKnowledgeMatch | undefined {
  return row<CourseKnowledgeMatch>(db, `SELECT * FROM course_knowledge_matches WHERE id = ?`, id);
}

export function createLearningPlan(
  db: Database,
  jobId: string,
  targetCourseId: string | null,
  stepsJson: string | null
): CourseLearningPlan {
  const plan: CourseLearningPlan = {
    id: newId(),
    job_id: jobId,
    target_course_id: targetCourseId,
    steps_json: stepsJson,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO course_learning_plans (id, job_id, target_course_id, steps_json, created_at) VALUES (?,?,?,?,?)`,
    plan.id,
    plan.job_id,
    plan.target_course_id,
    plan.steps_json,
    plan.created_at
  );
  return plan;
}

export function getLearningPlanByJob(db: Database, jobId: string): CourseLearningPlan | undefined {
  return row<CourseLearningPlan>(db, `SELECT * FROM course_learning_plans WHERE job_id = ? LIMIT 1`, jobId);
}

export function getImportJobDetail(db: Database, id: string): ImportJobDetail | undefined {
  const job = getImportJob(db, id);
  if (!job) return undefined;
  return {
    ...job,
    logs: rows<CourseImportLog>(db, `SELECT * FROM course_import_logs WHERE job_id = ? ORDER BY created_at ASC`, id),
    analyses: rows<CourseContentAnalysis>(db, `SELECT * FROM course_content_analyses WHERE job_id = ? ORDER BY created_at ASC`, id),
    extractions: rows<CourseConceptExtraction>(db, `SELECT * FROM course_concept_extractions WHERE job_id = ? ORDER BY created_at ASC`, id),
    matches: rows<CourseKnowledgeMatch>(db, `SELECT * FROM course_knowledge_matches WHERE job_id = ? ORDER BY confidence DESC, created_at ASC`, id),
    plan: getLearningPlanByJob(db, id) ?? null,
  };
}

export function clearJobArtifacts(db: Database, jobId: string): void {
  for (const table of ['course_learning_plans', 'course_knowledge_matches', 'course_concept_extractions', 'course_content_analyses', 'course_import_logs']) {
    run(db, `DELETE FROM ${table} WHERE job_id = ?`, jobId);
  }
}
