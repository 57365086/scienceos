import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { ResearchPaper, ResearchProject, ResearchRecord } from '../models/types.js';

// ---------- projects ----------

export interface CreateProjectInput {
  title: string;
  description?: string | null;
  research_question?: string | null;
  hypothesis?: string | null;
  method?: string | null;
  results?: string | null;
  conclusion?: string | null;
  subject_ids?: string[];
  knowledge_point_ids?: string[];
}

export interface UpdateProjectInput {
  title?: string;
  description?: string | null;
  research_question?: string | null;
  hypothesis?: string | null;
  method?: string | null;
  results?: string | null;
  conclusion?: string | null;
  status?: string;
  progress?: number;
  subject_ids?: string[];
  knowledge_point_ids?: string[];
}

export function createProject(db: Database, userId: string, input: CreateProjectInput): ResearchProject {
  const now = nowIso();
  const project: ResearchProject = {
    id: newId(),
    user_id: userId,
    title: input.title.trim(),
    description: input.description ?? null,
    research_question: input.research_question ?? null,
    hypothesis: input.hypothesis ?? null,
    method: input.method ?? null,
    results: input.results ?? null,
    conclusion: input.conclusion ?? null,
    status: 'ACTIVE',
    progress: 0,
    subject_ids_json: input.subject_ids?.length ? JSON.stringify(input.subject_ids) : null,
    knowledge_point_ids_json: input.knowledge_point_ids?.length ? JSON.stringify(input.knowledge_point_ids) : null,
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO research_projects
      (id, user_id, title, description, research_question, hypothesis, method, results, conclusion,
       status, progress, subject_ids_json, knowledge_point_ids_json, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    project.id, project.user_id, project.title, project.description, project.research_question,
    project.hypothesis, project.method, project.results, project.conclusion, project.status,
    project.progress, project.subject_ids_json, project.knowledge_point_ids_json,
    project.created_at, project.updated_at
  );
  return project;
}

export function getProject(db: Database, id: string): ResearchProject | undefined {
  return row<ResearchProject>(db, `SELECT * FROM research_projects WHERE id = ?`, id);
}

export function listProjects(db: Database, userId: string): ResearchProject[] {
  return rows<ResearchProject>(db, `SELECT * FROM research_projects WHERE user_id = ? ORDER BY updated_at DESC`, userId);
}

export function updateProject(db: Database, id: string, input: UpdateProjectInput): ResearchProject | undefined {
  const existing = getProject(db, id);
  if (!existing) return undefined;
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => { sets.push(`${col} = ?`); params.push(v); };
  if (input.title !== undefined) add('title', input.title.trim());
  if (input.description !== undefined) add('description', input.description);
  if (input.research_question !== undefined) add('research_question', input.research_question);
  if (input.hypothesis !== undefined) add('hypothesis', input.hypothesis);
  if (input.method !== undefined) add('method', input.method);
  if (input.results !== undefined) add('results', input.results);
  if (input.conclusion !== undefined) add('conclusion', input.conclusion);
  if (input.status !== undefined) add('status', input.status);
  if (input.progress !== undefined) add('progress', Math.max(0, Math.min(1, input.progress)));
  if (input.subject_ids !== undefined) add('subject_ids_json', input.subject_ids.length ? JSON.stringify(input.subject_ids) : null);
  if (input.knowledge_point_ids !== undefined) add('knowledge_point_ids_json', input.knowledge_point_ids.length ? JSON.stringify(input.knowledge_point_ids) : null);
  if (sets.length === 0) return existing;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE research_projects SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  return getProject(db, id);
}

export function deleteProject(db: Database, id: string): boolean {
  return run(db, `DELETE FROM research_projects WHERE id = ?`, id).changes > 0;
}

// ---------- papers ----------

export interface CreatePaperInput {
  project_id?: string | null;
  title: string;
  authors?: string | null;
  year?: number | null;
  journal?: string | null;
  doi?: string | null;
  url?: string | null;
  bibtex?: string | null;
  abstract?: string | null;
  reading_status?: string;
  tags?: string[];
}

export interface UpdatePaperInput {
  project_id?: string | null;
  title?: string;
  authors?: string | null;
  year?: number | null;
  journal?: string | null;
  doi?: string | null;
  url?: string | null;
  bibtex?: string | null;
  abstract?: string | null;
  reading_status?: string;
  tags?: string[];
}

export function createPaper(db: Database, userId: string, input: CreatePaperInput): ResearchPaper {
  const now = nowIso();
  const paper: ResearchPaper = {
    id: newId(), user_id: userId, project_id: input.project_id ?? null,
    title: input.title.trim(), authors: input.authors ?? null, year: input.year ?? null,
    journal: input.journal ?? null, doi: input.doi ?? null, url: input.url ?? null,
    bibtex: input.bibtex ?? null, abstract: input.abstract ?? null,
    reading_status: (input.reading_status as ResearchPaper['reading_status']) ?? 'TODO',
    tags_json: input.tags?.length ? JSON.stringify(input.tags) : null,
    created_at: now, updated_at: now, version: 1,
  };
  run(
    db,
    `INSERT INTO research_papers
      (id, user_id, project_id, title, authors, year, journal, doi, url, bibtex, abstract, reading_status, tags_json, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    paper.id, paper.user_id, paper.project_id, paper.title, paper.authors, paper.year,
    paper.journal, paper.doi, paper.url, paper.bibtex, paper.abstract, paper.reading_status,
    paper.tags_json, paper.created_at, paper.updated_at
  );
  return paper;
}

export function getPaper(db: Database, id: string): ResearchPaper | undefined {
  return row<ResearchPaper>(db, `SELECT * FROM research_papers WHERE id = ?`, id);
}

export function listPapersByProject(db: Database, projectId: string): ResearchPaper[] {
  return rows<ResearchPaper>(db, `SELECT * FROM research_papers WHERE project_id = ? ORDER BY year DESC, created_at DESC`, projectId);
}

export function listPapersByUser(db: Database, userId: string): ResearchPaper[] {
  return rows<ResearchPaper>(db, `SELECT * FROM research_papers WHERE user_id = ? ORDER BY year DESC, created_at DESC`, userId);
}

export function updatePaper(db: Database, id: string, input: UpdatePaperInput): ResearchPaper | undefined {
  const existing = getPaper(db, id);
  if (!existing) return undefined;
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => { sets.push(`${col} = ?`); params.push(v); };
  if (input.project_id !== undefined) add('project_id', input.project_id);
  if (input.title !== undefined) add('title', input.title.trim());
  if (input.authors !== undefined) add('authors', input.authors);
  if (input.year !== undefined) add('year', input.year);
  if (input.journal !== undefined) add('journal', input.journal);
  if (input.doi !== undefined) add('doi', input.doi);
  if (input.url !== undefined) add('url', input.url);
  if (input.bibtex !== undefined) add('bibtex', input.bibtex);
  if (input.abstract !== undefined) add('abstract', input.abstract);
  if (input.reading_status !== undefined) add('reading_status', input.reading_status);
  if (input.tags !== undefined) add('tags_json', input.tags.length ? JSON.stringify(input.tags) : null);
  if (sets.length === 0) return existing;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE research_papers SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  return getPaper(db, id);
}

export function deletePaper(db: Database, id: string): boolean {
  return run(db, `DELETE FROM research_papers WHERE id = ?`, id).changes > 0;
}

// ---------- records ----------

export interface CreateRecordInput {
  project_id: string;
  paper_id?: string | null;
  record_type?: string;
  title: string;
  content?: string | null;
  formula_latex?: string | null;
  data?: unknown;
  knowledge_point_ids?: string[];
}

export interface UpdateRecordInput {
  paper_id?: string | null;
  record_type?: string;
  title?: string;
  content?: string | null;
  formula_latex?: string | null;
  data?: unknown;
  knowledge_point_ids?: string[];
}

export function createRecord(db: Database, userId: string, input: CreateRecordInput): ResearchRecord {
  const now = nowIso();
  const record: ResearchRecord = {
    id: newId(), user_id: userId, project_id: input.project_id, paper_id: input.paper_id ?? null,
    record_type: (input.record_type as ResearchRecord['record_type']) ?? 'NOTE',
    title: input.title.trim(), content: input.content ?? null, formula_latex: input.formula_latex ?? null,
    data_json: input.data != null ? JSON.stringify(input.data) : null,
    knowledge_point_ids_json: input.knowledge_point_ids?.length ? JSON.stringify(input.knowledge_point_ids) : null,
    created_at: now, updated_at: now, version: 1,
  };
  run(
    db,
    `INSERT INTO research_records
      (id, user_id, project_id, paper_id, record_type, title, content, formula_latex, data_json, knowledge_point_ids_json, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    record.id, record.user_id, record.project_id, record.paper_id, record.record_type,
    record.title, record.content, record.formula_latex, record.data_json, record.knowledge_point_ids_json,
    record.created_at, record.updated_at
  );
  return record;
}

export function getRecord(db: Database, id: string): ResearchRecord | undefined {
  return row<ResearchRecord>(db, `SELECT * FROM research_records WHERE id = ?`, id);
}

export function listRecordsByProject(db: Database, projectId: string): ResearchRecord[] {
  return rows<ResearchRecord>(db, `SELECT * FROM research_records WHERE project_id = ? ORDER BY created_at DESC`, projectId);
}

export function updateRecord(db: Database, id: string, input: UpdateRecordInput): ResearchRecord | undefined {
  const existing = getRecord(db, id);
  if (!existing) return undefined;
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => { sets.push(`${col} = ?`); params.push(v); };
  if (input.paper_id !== undefined) add('paper_id', input.paper_id);
  if (input.record_type !== undefined) add('record_type', input.record_type);
  if (input.title !== undefined) add('title', input.title.trim());
  if (input.content !== undefined) add('content', input.content);
  if (input.formula_latex !== undefined) add('formula_latex', input.formula_latex);
  if (input.data !== undefined) add('data_json', input.data == null ? null : JSON.stringify(input.data));
  if (input.knowledge_point_ids !== undefined) add('knowledge_point_ids_json', input.knowledge_point_ids.length ? JSON.stringify(input.knowledge_point_ids) : null);
  if (sets.length === 0) return existing;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE research_records SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  return getRecord(db, id);
}

export function deleteRecord(db: Database, id: string): boolean {
  return run(db, `DELETE FROM research_records WHERE id = ?`, id).changes > 0;
}
