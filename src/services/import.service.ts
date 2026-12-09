import type { Database } from '../db/database.js';
import { ApiError } from './focus.service.js';
import { detectProvider } from '../providers/registry.js';
import type { CourseProvider } from '../providers/types.js';
import {
  addExternalVideo,
  createExternalCourse,
  findExternalCourse,
} from '../repos/external.repo.js';
import type { ExternalCourse } from '../models/types.js';

export interface ImportResult {
  course: ExternalCourse;
  isNew: boolean;
}

/**
 * Import an external course from a platform URL.
 * `provider` may be injected for tests; otherwise it is auto-detected.
 */
export async function importExternalCourse(
  db: Database,
  url: string,
  provider?: CourseProvider
): Promise<ImportResult> {
  const prov = provider ?? (await detectProvider(url));
  if (!prov) {
    throw new ApiError(400, '无法识别该链接：当前仅支持哔哩哔哩视频/合集链接');
  }
  const resolved = await prov.resolve(url);
  if (!resolved) {
    throw new ApiError(400, '无法解析该链接');
  }

  const meta = await prov.fetchMetadata(resolved.external_id);

  // Idempotent dedupe by canonical external id.
  const existing = findExternalCourse(db, prov.id, meta.external_id);
  if (existing) {
    return { course: existing, isNew: false };
  }

  const course = createExternalCourse(db, {
    provider: prov.id,
    source_url: url.trim(),
    external_id: meta.external_id,
    title: meta.title,
    description: meta.description,
    cover_url: meta.cover_url,
    author: meta.author,
    total_pages: meta.total_pages,
    embed_allowed: meta.embed_allowed,
    meta_json: JSON.stringify(meta.raw),
  });
  meta.videos.forEach((v, i) => addExternalVideo(db, course.id, v, i));
  return { course, isNew: true };
}
