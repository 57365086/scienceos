import type { Database } from '../db/database.js';
import { row, rows, run } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { ExternalCourse, ExternalCourseDetail, ExternalVideo } from '../models/types.js';
import type { ProviderVideo } from '../providers/types.js';

export interface CreateExternalCourseInput {
  provider: string;
  source_url: string;
  external_id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  author: string | null;
  total_pages: number;
  embed_allowed: boolean;
  meta_json: string | null;
}

export function createExternalCourse(db: Database, input: CreateExternalCourseInput): ExternalCourse {
  const now = nowIso();
  const course: ExternalCourse = {
    id: newId(),
    provider: input.provider,
    source_url: input.source_url,
    external_id: input.external_id,
    title: input.title,
    description: input.description,
    cover_url: input.cover_url,
    author: input.author,
    total_pages: input.total_pages,
    status: 'IMPORTED',
    embed_allowed: input.embed_allowed ? 1 : 0,
    meta_json: input.meta_json,
    import_error: null,
    created_at: now,
    updated_at: now,
    version: 1,
  };
  run(
    db,
    `INSERT INTO external_courses
      (id, provider, source_url, external_id, title, description, cover_url, author,
       total_pages, status, embed_allowed, meta_json, import_error, created_at, updated_at, version)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    course.id,
    course.provider,
    course.source_url,
    course.external_id,
    course.title,
    course.description,
    course.cover_url,
    course.author,
    course.total_pages,
    course.status,
    course.embed_allowed,
    course.meta_json,
    course.import_error,
    course.created_at,
    course.updated_at
  );
  return course;
}

export function findExternalCourse(
  db: Database,
  provider: string,
  external_id: string
): ExternalCourse | undefined {
  return row<ExternalCourse>(
    db,
    `SELECT * FROM external_courses WHERE provider = ? AND external_id = ? LIMIT 1`,
    provider,
    external_id
  );
}

export function getExternalCourse(db: Database, id: string): ExternalCourse | undefined {
  return row<ExternalCourse>(db, `SELECT * FROM external_courses WHERE id = ?`, id);
}

export function listExternalCourses(db: Database): ExternalCourse[] {
  return rows<ExternalCourse>(db, `SELECT * FROM external_courses ORDER BY created_at DESC`);
}

export function getExternalCourseDetail(db: Database, id: string): ExternalCourseDetail | undefined {
  const course = getExternalCourse(db, id);
  if (!course) return undefined;
  const videos = rows<ExternalVideo>(
    db,
    `SELECT * FROM external_videos WHERE external_course_id = ? ORDER BY position ASC, page ASC`,
    id
  );
  return { ...course, videos };
}

export function getExternalVideos(db: Database, courseId: string): ExternalVideo[] {
  return rows<ExternalVideo>(
    db,
    `SELECT * FROM external_videos WHERE external_course_id = ? ORDER BY position ASC, page ASC`,
    courseId
  );
}

export function addExternalVideo(db: Database, courseId: string, v: ProviderVideo, position: number): ExternalVideo {
  const now = nowIso();
  const video: ExternalVideo = {
    id: newId(),
    external_course_id: courseId,
    page: v.page,
    title: v.title,
    cid: v.cid,
    duration_seconds: v.duration_seconds,
    position,
    created_at: now,
    updated_at: now,
  };
  run(
    db,
    `INSERT INTO external_videos (id, external_course_id, page, title, cid, duration_seconds, position, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    video.id,
    video.external_course_id,
    video.page,
    video.title,
    video.cid,
    video.duration_seconds,
    video.position,
    video.created_at,
    video.updated_at
  );
  return video;
}

export function deleteExternalCourse(db: Database, id: string): boolean {
  const r = run(db, `DELETE FROM external_courses WHERE id = ?`, id);
  return r.changes > 0;
}

export function countExternalCourses(db: Database): number {
  const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM external_courses`);
  return r?.n ?? 0;
}
