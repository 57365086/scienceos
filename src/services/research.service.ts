import type { Database } from '../db/database.js';
import { getProject, getPaper, listPapersByProject, listPapersByUser, listRecordsByProject } from '../repos/research.repo.js';
import { getKnowledgePoint } from '../repos/course.repo.js';
import { parseJson } from '../lib/util.js';
import type { ResearchPaper, ResearchProjectDetail } from '../models/types.js';

export function getProjectDetail(db: Database, projectId: string): ResearchProjectDetail | undefined {
  const project = getProject(db, projectId);
  if (!project) return undefined;

  const subjectIds = parseJson<string[]>(project.subject_ids_json, []);
  const kpIds = parseJson<string[]>(project.knowledge_point_ids_json, []);

  const subjects = subjectIds.map((id) => {
    const s = db.prepare(`SELECT id, name, code FROM subjects WHERE id = ?`).get(id) as
      | { id: string; name: string; code: string }
      | undefined;
    return s ?? { id, name: id, code: id };
  });

  const knowledge_points = kpIds.map((id) => {
    const kp = getKnowledgePoint(db, id);
    return kp ? { id: kp.id, name: kp.name } : { id, name: id };
  });

  return {
    ...project,
    subjects,
    knowledge_points,
    papers: listPapersByProject(db, projectId),
    records: listRecordsByProject(db, projectId),
  };
}

function sanitizeKey(s: string): string {
  return s
    .trim()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/\s+/g, '')
    .toLowerCase()
    .slice(0, 20);
}

function firstAuthorSurname(authors: string | null): string {
  if (!authors) return 'unknown';
  const first = authors.split(/,| and |;|&/)[0].trim().replace(/\bet al\.?/i, '').trim();
  const parts = first.split(/\s+/);
  if (parts.length === 0) return 'unknown';
  // "First ... Last" -> last token; "Last, First" already reduced by the comma split.
  return sanitizeKey(parts[parts.length - 1]) || 'unknown';
}

/**
 * Generate a BibTeX @article entry from the stored metadata fields.
 * Deterministic formatting of user-entered data — no fabricated content.
 */
export function generateBibtex(paper: ResearchPaper): string {
  const key = `${firstAuthorSurname(paper.authors)}${paper.year ?? ''}` || sanitizeKey(paper.title) || `ref${paper.id.slice(0, 8)}`;
  const fields: string[] = [];
  if (paper.authors) fields.push(`  author = {${paper.authors}}`);
  if (paper.title) fields.push(`  title = {${paper.title}}`);
  if (paper.journal) fields.push(`  journal = {${paper.journal}}`);
  if (paper.year) fields.push(`  year = {${paper.year}}`);
  if (paper.doi) fields.push(`  doi = {${paper.doi}}`);
  if (paper.url) fields.push(`  url = {${paper.url}}`);
  return `@article{${key},\n${fields.join(',\n')}\n}`;
}

export function getPaperWithBibtex(db: Database, paperId: string): { paper: ResearchPaper; bibtex: string } | undefined {
  const paper = getPaper(db, paperId);
  if (!paper) return undefined;
  return { paper, bibtex: generateBibtex(paper) };
}

/** Zotero-style library export: concatenate all user papers as BibTeX entries with unique keys. */
export function generateBibtexLibrary(db: Database, userId: string): { count: number; bibtex: string } {
  const papers = listPapersByUser(db, userId);
  const used = new Map<string, number>();
  const entries = papers.map((paper) => {
    let entry = generateBibtex(paper);
    const keyMatch = entry.match(/^@article\{([^,]+),/);
    if (keyMatch) {
      const baseKey = keyMatch[1];
      const seen = used.get(baseKey) ?? 0;
      used.set(baseKey, seen + 1);
      if (seen > 0) {
        const uniqueKey = `${baseKey}${String.fromCharCode(96 + seen)}`;
        entry = entry.replace(`@article{${baseKey},`, `@article{${uniqueKey},`);
      }
    }
    return entry;
  });
  return { count: papers.length, bibtex: entries.join('\n\n') };
}
