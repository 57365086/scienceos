import type { Database } from '../db/database.js';
import { row, rows } from '../db/database.js';

/**
 * Full JSON export of the user's data (PART 21: 用户必须可以导出个人笔记和学习记录).
 * Deterministic dump of the local database; supports backup/migration/review.
 */
export function exportUserData(db: Database, userId: string): Record<string, unknown> {
  return {
    exported_at: new Date().toISOString(),
    app: 'scienceos',
    schema_version: (row<{ v: number }>(db, `SELECT MAX(version) AS v FROM schema_migrations`)?.v ?? 0),
    user: row(db, `SELECT * FROM users WHERE id = ?`, userId),
    stats: row(db, `SELECT * FROM user_stats WHERE user_id = ?`, userId),
    xp_transactions: rows(db, `SELECT * FROM xp_transactions WHERE user_id = ? ORDER BY created_at ASC`, userId),
    subject_stats: rows(db, `SELECT * FROM subject_stats WHERE user_id = ?`, userId),
    achievements: rows(db, `SELECT * FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at ASC`, userId),
    courses: rows(db, `SELECT * FROM courses ORDER BY created_at ASC`),
    chapters: rows(db, `SELECT * FROM chapters ORDER BY created_at ASC`),
    knowledge_points: rows(db, `SELECT * FROM knowledge_points ORDER BY created_at ASC`),
    graph_edges: rows(db, `SELECT * FROM graph_edges ORDER BY created_at ASC`),
    review_items: rows(db, `SELECT * FROM review_items WHERE user_id = ? ORDER BY created_at ASC`, userId),
    learning_events: rows(db, `SELECT * FROM learning_events WHERE user_id = ? ORDER BY created_at ASC`, userId),
    focus_tasks: rows(db, `SELECT * FROM focus_tasks WHERE user_id = ? ORDER BY created_at ASC`, userId),
    focus_sessions: rows(db, `SELECT * FROM focus_sessions ORDER BY ended_at ASC`),
    focus_interruptions: rows(db, `SELECT * FROM focus_interruptions ORDER BY occurred_at ASC`),
    learning_plans: rows(db, `SELECT * FROM learning_plans WHERE user_id = ? ORDER BY created_at ASC`, userId),
    learning_plan_tasks: rows(db, `SELECT * FROM learning_plan_tasks ORDER BY created_at ASC`),
    external_courses: rows(db, `SELECT * FROM external_courses ORDER BY created_at ASC`),
    external_videos: rows(db, `SELECT * FROM external_videos ORDER BY position ASC`),
    import_jobs: rows(db, `SELECT * FROM course_import_jobs ORDER BY created_at ASC`),
    import_logs: rows(db, `SELECT * FROM course_import_logs ORDER BY created_at ASC, id ASC`),
    content_analyses: rows(db, `SELECT * FROM course_content_analyses ORDER BY created_at ASC`),
    concept_extractions: rows(db, `SELECT * FROM course_concept_extractions ORDER BY created_at ASC, id ASC`),
    knowledge_matches: rows(db, `SELECT * FROM course_knowledge_matches ORDER BY created_at ASC, id ASC`),
    textbook_matches: rows(db, `SELECT * FROM course_textbook_matches ORDER BY created_at ASC, id ASC`),
    exercise_matches: rows(db, `SELECT * FROM course_exercise_matches ORDER BY created_at ASC, id ASC`),
    import_learning_plans: rows(db, `SELECT * FROM course_learning_plans ORDER BY created_at ASC`),
    textbooks: rows(db, `SELECT * FROM textbooks ORDER BY created_at ASC`),
    research_projects: rows(db, `SELECT * FROM research_projects WHERE user_id = ? ORDER BY created_at ASC`, userId),
    research_papers: rows(db, `SELECT * FROM research_papers WHERE user_id = ? ORDER BY created_at ASC`, userId),
    research_records: rows(db, `SELECT * FROM research_records WHERE user_id = ? ORDER BY created_at ASC`, userId),
    flashcards: rows(db, `SELECT * FROM flashcards WHERE user_id = ? ORDER BY created_at ASC`, userId),
    notes: rows(db, `SELECT * FROM notes WHERE user_id = ? ORDER BY created_at ASC`, userId),
    note_links: rows(db, `SELECT * FROM note_links ORDER BY created_at ASC`),
    notifications: rows(db, `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at ASC`, userId),
    notification_preferences: row(db, `SELECT * FROM notification_preferences WHERE user_id = ?`, userId),
    ai_calls: rows(db, `SELECT * FROM ai_calls ORDER BY created_at ASC`),
  };
}
