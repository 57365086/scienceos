import type { Database } from '../db/database.js';
import { getCourse, getKnowledgePoint } from '../repos/course.repo.js';
import {
  clearNoteLinks,
  createNote,
  deleteNote,
  getNote,
  getNoteByTitle,
  insertNoteLink,
  listAllNotesForLinks,
  listBacklinks,
  listNotesByUser,
  listOutgoingLinks,
  updateNote,
} from '../repos/note.repo.js';
import { parseJson } from '../lib/util.js';
import { ApiError } from './focus.service.js';
import type { Note, NoteDetail, NoteListItem } from '../models/types.js';

const WIKI_LINK_RE = /\[\[([^\[\]\n|]+)(?:\|[^\[\]\n]*)?\]\]/g;

/** Extract unique `[[wiki link]]` targets in order of appearance (case-insensitive dedupe). */
export function extractWikiLinks(content: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  const re = new RegExp(WIKI_LINK_RE.source, 'g');
  while ((m = re.exec(content)) !== null) {
    const title = m[1].trim();
    const key = title.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    out.push(title);
  }
  return out;
}

/** Recompute the note link table: wiki-link text resolves to a note when titles match (case-insensitive). */
export function syncNoteLinks(db: Database): void {
  const notes = listAllNotesForLinks(db);
  const byTitle = new Map<string, string>();
  for (const n of notes) byTitle.set(n.title.trim().toLowerCase(), n.id);
  clearNoteLinks(db);
  for (const n of notes) {
    for (const title of extractWikiLinks(n.content)) {
      insertNoteLink(db, n.id, title, byTitle.get(title.toLowerCase()) ?? null);
    }
  }
}

function normalizeTags(tags: unknown): string[] | undefined {
  if (tags === undefined) return undefined;
  if (!Array.isArray(tags)) throw new ApiError(400, 'tags must be an array of strings');
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') throw new ApiError(400, 'tags must be an array of strings');
    const t = raw.trim();
    if (t && !out.includes(t)) out.push(t.slice(0, 40));
  }
  return out.slice(0, 20);
}

function resolveCourseId(
  db: Database,
  knowledgePointId: string | null | undefined,
  courseId: string | null | undefined
): string | null {
  if (courseId) {
    if (!getCourse(db, courseId)) throw new ApiError(404, `course ${courseId} not found`);
    return courseId;
  }
  if (knowledgePointId) {
    const kp = getKnowledgePoint(db, knowledgePointId);
    if (!kp) throw new ApiError(404, `knowledge point ${knowledgePointId} not found`);
    return kp.course_id;
  }
  return null;
}

function toListItem(db: Database, note: Note & { backlink_count: number; link_count: number }): NoteListItem {
  const kp = note.knowledge_point_id ? getKnowledgePoint(db, note.knowledge_point_id) : undefined;
  return {
    ...note,
    tags: parseJson<string[]>(note.tags_json, []),
    knowledge_point_name: kp?.name ?? null,
  };
}

export function listNotes(db: Database, userId: string, knowledgePointId?: string): NoteListItem[] {
  return listNotesByUser(db, userId, knowledgePointId).map((n) => toListItem(db, n));
}

export function getNoteDetail(db: Database, userId: string, id: string): NoteDetail {
  const note = getNote(db, id);
  if (!note || note.user_id !== userId) throw new ApiError(404, 'note not found');
  const kp = note.knowledge_point_id ? getKnowledgePoint(db, note.knowledge_point_id) : undefined;
  const outgoing = listOutgoingLinks(db, id).map((l) => ({
    target_title: l.target_title,
    target_note_id: l.target_note_id,
    resolved: !!l.target_note_id,
  }));
  return {
    ...note,
    tags: parseJson<string[]>(note.tags_json, []),
    knowledge_point_name: kp?.name ?? null,
    outgoing,
    backlinks: listBacklinks(db, id),
  };
}

export interface CreateNoteBody {
  title?: unknown;
  content?: unknown;
  tags?: unknown;
  knowledge_point_id?: unknown;
  course_id?: unknown;
}

export function createNoteFromBody(db: Database, userId: string, body: CreateNoteBody): NoteDetail {
  if (typeof body.title !== 'string' || !body.title.trim()) throw new ApiError(400, 'title is required');
  if (body.content !== undefined && typeof body.content !== 'string') throw new ApiError(400, 'content must be a string');
  const title = body.title.trim();
  if (getNoteByTitle(db, userId, title)) throw new ApiError(409, 'a note with this title already exists');
  if (body.knowledge_point_id !== undefined && body.knowledge_point_id !== null && typeof body.knowledge_point_id !== 'string') {
    throw new ApiError(400, 'knowledge_point_id must be a string');
  }
  const kpId = typeof body.knowledge_point_id === 'string' && body.knowledge_point_id.trim() ? body.knowledge_point_id.trim() : null;
  const courseIdRaw = typeof body.course_id === 'string' && body.course_id.trim() ? body.course_id.trim() : null;
  const courseId = resolveCourseId(db, kpId, courseIdRaw);
  const note = createNote(db, userId, {
    title,
    content: typeof body.content === 'string' ? body.content : '',
    tags: normalizeTags(body.tags),
    knowledge_point_id: kpId,
    course_id: courseId,
  });
  syncNoteLinks(db);
  return getNoteDetail(db, userId, note.id);
}

export function updateNoteFromBody(db: Database, userId: string, id: string, body: Record<string, unknown>): NoteDetail {
  const existing = getNote(db, id);
  if (!existing || existing.user_id !== userId) throw new ApiError(404, 'note not found');
  const patch: {
    title?: string;
    content?: string;
    tags?: string[];
    knowledge_point_id?: string | null;
    course_id?: string | null;
  } = {};
  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim()) throw new ApiError(400, 'title must be a non-empty string');
    const title = body.title.trim();
    if (getNoteByTitle(db, userId, title, id)) throw new ApiError(409, 'a note with this title already exists');
    patch.title = title;
  }
  if (body.content !== undefined) {
    if (typeof body.content !== 'string') throw new ApiError(400, 'content must be a string');
    patch.content = body.content;
  }
  patch.tags = normalizeTags(body.tags);
  if (body.knowledge_point_id !== undefined) {
    if (body.knowledge_point_id !== null && typeof body.knowledge_point_id !== 'string') {
      throw new ApiError(400, 'knowledge_point_id must be a string or null');
    }
    patch.knowledge_point_id = typeof body.knowledge_point_id === 'string' && body.knowledge_point_id.trim() ? body.knowledge_point_id.trim() : null;
  }
  if (body.course_id !== undefined) {
    if (body.course_id !== null && typeof body.course_id !== 'string') {
      throw new ApiError(400, 'course_id must be a string or null');
    }
    patch.course_id = typeof body.course_id === 'string' && body.course_id.trim() ? body.course_id.trim() : null;
  }
  const nextKp = patch.knowledge_point_id !== undefined ? patch.knowledge_point_id : existing.knowledge_point_id;
  const nextCourse = patch.course_id !== undefined ? patch.course_id : existing.course_id;
  if (patch.knowledge_point_id !== undefined && nextKp && !getKnowledgePoint(db, nextKp)) {
    throw new ApiError(404, `knowledge point ${nextKp} not found`);
  }
  if (patch.course_id !== undefined && nextCourse && !getCourse(db, nextCourse)) {
    throw new ApiError(404, `course ${nextCourse} not found`);
  }
  if (patch.knowledge_point_id !== undefined && patch.course_id === undefined && nextKp) {
    patch.course_id = getKnowledgePoint(db, nextKp)?.course_id ?? null;
  }
  updateNote(db, id, patch);
  syncNoteLinks(db);
  return getNoteDetail(db, userId, id);
}

export function removeNote(db: Database, userId: string, id: string): void {
  const existing = getNote(db, id);
  if (!existing || existing.user_id !== userId) throw new ApiError(404, 'note not found');
  deleteNote(db, id);
  syncNoteLinks(db);
}

export function exportNotesMarkdown(db: Database, userId: string): string {
  const notes = listNotesByUser(db, userId);
  if (notes.length === 0) return '# ScienceOS Notes\n\n(no notes)\n';
  const blocks = notes.map((n) => {
    const tags = parseJson<string[]>(n.tags_json, []);
    const front = [
      '---',
      `title: ${JSON.stringify(n.title)}`,
      `tags: [${tags.map((t) => JSON.stringify(t)).join(', ')}]`,
      `updated_at: ${n.updated_at}`,
      '---',
      '',
      `# ${n.title}`,
      '',
      n.content.trim(),
    ];
    return front.join('\n');
  });
  return `${blocks.join('\n\n')}\n`;
}

export function exportSingleNoteMarkdown(db: Database, userId: string, id: string): string {
  const detail = getNoteDetail(db, userId, id);
  return `# ${detail.title}\n\n${detail.content}\n`;
}
