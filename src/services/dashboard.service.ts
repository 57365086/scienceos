import type { Database } from '../db/database.js';
import { getCourse, listCourses } from '../repos/course.repo.js';
import { countKnowledgePoints } from '../repos/course.repo.js';
import { getActiveTask, countCompletedTasks, sumCompletedDuration } from '../repos/focus.repo.js';
import { listActiveDays, listLearningEventsByUser, todayStats } from '../repos/learning.repo.js';
import { getUserById } from '../repos/user.repo.js';
import { toView } from './focus.service.js';
import type { DashboardData, LearningEvent } from '../models/types.js';

function localDayPrefix(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayKey(d: Date): string {
  return localDayPrefix(d);
}

export function computeStreak(activeDays: string[]): number {
  const set = new Set(activeDays);
  let streak = 0;
  const cursor = new Date();
  // Allow the streak to continue through today if today has no event yet.
  if (!set.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (set.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getDashboard(db: Database, userId: string): DashboardData {
  const user = getUserById(db, userId);
  if (!user) throw new Error(`User ${userId} not found`);

  const today = todayStats(db, userId, localDayPrefix());
  const activeDays = listActiveDays(db, userId);
  const streak = computeStreak(activeDays);

  const activeTaskRow = getActiveTask(db, userId);
  const activeTask = activeTaskRow ? toView(activeTaskRow) : null;

  const currentCourse = activeTask?.course_id
    ? getCourse(db, activeTask.course_id) ?? null
    : listCourses(db)[0] ?? null;

  const recentEvents = listLearningEventsByUser(db, userId, 20);

  const courseProgress = listCourses(db).map((c) => {
    const detail = { chapters: 0, knowledge_points: 0 };
    const c1 = rowCount(db, 'chapters', 'course_id', c.id);
    const c2 = rowCount(db, 'knowledge_points', 'course_id', c.id);
    detail.chapters = c1;
    detail.knowledge_points = c2;
    return { course_id: c.id, title: c.title, chapters: detail.chapters, knowledge_points: detail.knowledge_points };
  });

  return {
    user,
    today,
    streak_days: streak,
    total_focused_seconds: sumCompletedDuration(db),
    total_completed_tasks: countCompletedTasks(db),
    course_count: listCourses(db).length,
    knowledge_point_count: countKnowledgePoints(db),
    active_task: activeTask,
    current_course: currentCourse,
    recent_events: recentEvents as LearningEvent[],
    course_progress: courseProgress,
  };
}

function rowCount(db: Database, table: 'chapters' | 'knowledge_points', col: string, id: string): number {
  const stmt = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`);
  const r = stmt.get(id) as { n: number } | undefined;
  return r?.n ?? 0;
}
