import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { Note } from '../models/types.js';

export interface CreateNoteInput {
  title: string;
  content: string;
  tags?: string[];
  knowledge_point_id?: string | null;
  course_id?: string | null;
}

export interface UpdateNoteInput {
  title?: string;
  content?: string;
  tags?: string[];
  knowledge_point_id?: string | null;
  course_id?: string | null;
}

export function getNote(db: Database, id: string): Note | undefined {
  return row<Note>(db, `SELECT * FROM notes WHERE id = ?`, id);
}

export function getNoteByTitle(db: Database, userId: string, title: string, excludeId?: string): Note | undefined {
  if (excludeId) {
    return row<Note>(
      db,
      `SELECT * FROM notes WHERE user_id = ? AND LOWER(title) = LOWER(?) AND id != ? LIMIT 1`,
      userId,
      title,
      excludeId
    );
  }
  return row<Note>(
    db,
    `SELECT * FROM notes WHERE user_id = ? AND LOWER(title) = LOWER(?) LIMIT 1`,
    userId,
    title
  );
}

export interface NoteWithCounts extends Note {
  backlink_count: number;
  link_count: number;
}

export function listNotesByUser(db: Database, userId: string, knowledgePointId?: string): NoteWithCounts[] {
  const base = `SELECT n.*,
      (SELECT COUNT(*) FROM note_links l WHERE l.target_note_id = n.id) AS backlink_count,
      (SELECT COUNT(*) FROM note_links l WHERE l.source_note_id = n.id) AS link_count
    FROM notes n WHERE n.user_id = ?`;
  if (knowledgePointId) {
    return rows<NoteWithCounts>(
      db,
      `${base} AND n.knowledge_point_id = ? ORDER BY n.updated_at DESC, n.created_at DESC`,
      userId,
      knowledgePointId
    );
  }
  return rows<NoteWithCounts>(db, `${base} ORDER BY n.updated_at DESC, n.created_at DESC`, userId);
}

export function createNote(db: Database, userId: string, input: CreateNoteInput): Note {
  const now = nowIso();
  const note: Note = {
    id: newId(),
    user_id: userId,
    title: input.title.trim(),
    content: input.content,
    tags_json: input.tags?.length ? JSON.stringify(input.tags) : null,
    knowledge_point_id: input.knowledge_point_id ?? null,
    course_id: input.course_id ?? null,
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO notes (id, user_id, title, content, tags_json, knowledge_point_id, course_id, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,1)`,
    note.id,
    note.user_id,
    note.title,
    note.content,
    note.tags_json,
    note.knowledge_point_id,
    note.course_id,
    note.created_at,
    note.updated_at
  );
  return note;
}

export function updateNote(db: Database, id: string, input: UpdateNoteInput): Note | undefined {
  const existing = getNote(db, id);
  if (!existing) return undefined;
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  if (input.title !== undefined) add('title', input.title.trim());
  if (input.content !== undefined) add('content', input.content);
  if (input.tags !== undefined) add('tags_json', input.tags.length ? JSON.stringify(input.tags) : null);
  if (input.knowledge_point_id !== undefined) add('knowledge_point_id', input.knowledge_point_id);
  if (input.course_id !== undefined) add('course_id', input.course_id);
  if (sets.length === 0) return existing;
  add('updated_at', nowIso());
  sets.push('version = version + 1');
  run(db, `UPDATE notes SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  return getNote(db, id);
}

export function deleteNote(db: Database, id: string): boolean {
  return run(db, `DELETE FROM notes WHERE id = ?`, id).changes > 0;
}

export function listAllNotesForLinks(db: Database): { id: string; title: string; content: string }[] {
  return rows<{ id: string; title: string; content: string }>(db, `SELECT id, title, content FROM notes`);
}

export function clearNoteLinks(db: Database): void {
  run(db, `DELETE FROM note_links`);
}

export function insertNoteLink(
  db: Database,
  sourceNoteId: string,
  targetTitle: string,
  targetNoteId: string | null
): void {
  run(
    db,
    `INSERT OR IGNORE INTO note_links (id, source_note_id, target_note_id, target_title, created_at)
     VALUES (?,?,?,?,?)`,
    newId(),
    sourceNoteId,
    targetNoteId,
    targetTitle,
    nowIso()
  );
}

export interface OutgoingLinkRow {
  target_title: string;
  target_note_id: string | null;
}

export function listOutgoingLinks(db: Database, sourceNoteId: string): OutgoingLinkRow[] {
  return rows<OutgoingLinkRow>(
    db,
    `SELECT target_title, target_note_id FROM note_links WHERE source_note_id = ? ORDER BY target_title COLLATE NOCASE ASC`,
    sourceNoteId
  );
}

export interface BacklinkRow {
  source_note_id: string;
  source_title: string;
}

export function listBacklinks(db: Database, targetNoteId: string): BacklinkRow[] {
  return rows<BacklinkRow>(
    db,
    `SELECT n.id AS source_note_id, n.title AS source_title
     FROM note_links l JOIN notes n ON n.id = l.source_note_id
     WHERE l.target_note_id = ? ORDER BY n.title COLLATE NOCASE ASC`,
    targetNoteId
  );
}
