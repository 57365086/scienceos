import type { Database } from '../db/database.js';
import { getExternalCourse, getExternalVideos } from '../repos/external.repo.js';
import {
  addAnalysis,
  addExtraction,
  addKnowledgeMatch,
  addLog,
  clearJobArtifacts,
  createImportJob,
  createLearningPlan,
  getImportJob,
  listJobsNotTerminal,
  updateImportJob,
} from '../repos/import-job.repo.js';
import { getLearningPath } from './graph.service.js';
import { analyzeContent } from './analysis.service.js';
import type { ImportJobStatus } from '../models/types.js';

export function startImportJob(db: Database, externalCourseId: string) {
  const job = createImportJob(db, externalCourseId);
  return job;
}

/** Process a job through all pipeline stages. Deterministic (no fabricated content). */
export async function processJob(db: Database, jobId: string): Promise<void> {
  const job = getImportJob(db, jobId);
  if (!job) return;
  const ec = getExternalCourse(db, job.external_course_id);
  if (!ec) {
    updateImportJob(db, jobId, { status: 'FAILED', error_message: 'external course not found', progress: 0 });
    return;
  }

  const stage = (name: ImportJobStatus, progress: number, message: string, level = 'INFO') => {
    updateImportJob(db, jobId, { status: name, current_stage: name, progress });
    addLog(db, jobId, name, message, level);
  };

  try {
    clearJobArtifacts(db, jobId);

    // 1. FETCHING_METADATA
    stage('FETCHING_METADATA', 0.1, `已获取元数据：${ec.title || ec.external_id}`);

    // 2. BUILDING_CURRICULUM (from multi-P videos)
    const videos = getExternalVideos(db, ec.id);
    stage('BUILDING_CURRICULUM', 0.25, `从 ${videos.length} 个分P建立课程目录`);

    // 3. ANALYZING_CONTENT (title/description/page titles — no transcript)
    const analysis = analyzeContent(db, {
      title: ec.title ?? '',
      description: ec.description,
      pageTitles: videos.map((v) => v.title ?? ''),
      userText: null,
    });
    const analyses = [];
    if (ec.title) analyses.push(addAnalysis(db, jobId, 'title', ec.title));
    if (ec.description) analyses.push(addAnalysis(db, jobId, 'description', ec.description));
    if (videos.length) {
      analyses.push(
        addAnalysis(db, jobId, 'page_titles', videos.map((v) => `P${v.page} ${v.title ?? ''}`).join('\n'))
      );
    }
    stage('ANALYZING_CONTENT', 0.4, `内容分析完成，发现 ${analysis.matches.length} 个候选知识点（无字幕，整体低置信度）`);

    // 4. MATCHING_KNOWLEDGE
    const matchRows = [];
    for (const m of analysis.matches) {
      const ext = addExtraction(db, jobId, analyses[0]?.id ?? null, m.concept, m.evidence);
      matchRows.push(
        addKnowledgeMatch(db, jobId, ext.id, m.matched_type, m.matched_id, m.matched_name, m.confidence)
      );
    }
    const high = matchRows.filter((m) => m.confidence === 'HIGH').length;
    const medium = matchRows.filter((m) => m.confidence === 'MEDIUM').length;
    const low = matchRows.filter((m) => m.confidence === 'LOW').length;
    stage('MATCHING_KNOWLEDGE', 0.55, `知识匹配完成：HIGH ${high} / MEDIUM ${medium} / LOW ${low}`);

    // 5. DISCOVERING_TEXTBOOKS (textbook library exists; auto-matching not wired yet)
    stage('DISCOVERING_TEXTBOOKS', 0.7, '教材清单已建立（/api/textbooks），但自动教材匹配尚未实现，本次不生成教材匹配', 'WARN');

    // 6. MATCHING_EXERCISES (question bank is not implemented)
    stage('MATCHING_EXERCISES', 0.8, '题库尚未建立，本次不生成练习匹配', 'WARN');

    // 7. GENERATING_PLAN
    let planTarget: string | null = null;
    const best =
      matchRows.find((m) => m.confidence === 'HIGH' && m.matched_type === 'course') ??
      matchRows.find((m) => m.matched_type === 'course') ??
      null;
    if (best?.matched_id) {
      const path = getLearningPath(db, best.matched_id);
      createLearningPlan(db, jobId, best.matched_id, JSON.stringify(path));
      planTarget = best.matched_name;
      stage('GENERATING_PLAN', 0.9, `已根据「${best.matched_name}」生成 ${path.length} 步学习路径`);
    } else {
      stage('GENERATING_PLAN', 0.9, '无高置信度课程匹配，未生成学习路径', 'WARN');
    }

    const finalStatus: ImportJobStatus = matchRows.length > 0 ? 'AWAITING_REVIEW' : 'COMPLETED';
    updateImportJob(db, jobId, {
      status: finalStatus,
      current_stage: null,
      progress: 1,
      result_json: JSON.stringify({ matches: matchRows.length, high, medium, low, plan: !!planTarget, low_confidence: true }),
    });
    addLog(
      db,
      jobId,
      finalStatus,
      finalStatus === 'AWAITING_REVIEW' ? '分析完成，等待人工审核（可接受/驳回匹配）' : '分析完成（未发现匹配项）'
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateImportJob(db, jobId, { status: 'FAILED', error_message: msg, progress: 0 });
    addLog(db, jobId, 'FAILED', msg, 'ERROR');
  }
}

/** Crash recovery: re-run jobs that were interrupted in a non-terminal state. */
export async function resumePendingJobs(db: Database): Promise<number> {
  const jobs = listJobsNotTerminal(db);
  for (const job of jobs) {
    updateImportJob(db, job.id, { status: 'PENDING', current_stage: null, error_message: null, progress: 0 });
  }
  await Promise.all(jobs.map((j) => processJob(db, j.id)));
  return jobs.length;
}
