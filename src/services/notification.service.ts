import type { Database } from '../db/database.js';
import {
  addNotification,
  getNotificationPreferences,
  listNotifications,
} from '../repos/gamification.repo.js';
import { getStats } from './gamification.service.js';
import { listDue } from './review.service.js';
import { todayStats } from '../repos/learning.repo.js';
import { parseJson } from '../lib/util.js';
import type { Notification } from '../models/types.js';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function inQuietHours(start: string, end: string): boolean {
  const now = nowHHMM();
  if (start <= end) return now >= start && now < end;
  return now >= start || now < end;
}

/**
 * Generate due in-app notifications, respecting user preferences (disabled types,
 * DND, quiet hours, rest days, daily-goal completion). One notification per type
 * per day (no duplicates). Platform notifications (Android WorkManager / desktop)
 * are out of scope for this runnable MVP and are noted honestly.
 */
export function generateDueNotifications(db: Database, userId: string): Notification[] {
  const prefs = getNotificationPreferences(db, userId);
  const stats = getStats(db, userId);
  const nowIso = new Date().toISOString();

  if (prefs.dnd) return [];
  if (stats.vacation_until && stats.vacation_until > nowIso) return [];
  if (stats.busy_until && stats.busy_until > nowIso) return [];
  if (prefs.quiet_start && prefs.quiet_end && inQuietHours(prefs.quiet_start, prefs.quiet_end)) return [];

  const today = todayKey();
  const restDays = parseJson<string[]>(prefs.rest_days_json, []);
  const isRestDay = restDays.includes(today);
  const existingTypes = new Set(
    listNotifications(db, userId, 50)
      .filter((n) => n.created_at >= `${today}T00:00:00.000Z`)
      .map((n) => n.type)
  );

  const created: Notification[] = [];
  const maybe = (
    type: string,
    enabled: number,
    title: string,
    body: string,
    actionType: string | null,
    actionRef: string | null
  ) => {
    if (!enabled || existingTypes.has(type)) return;
    const n = addNotification(db, userId, type, title, body, actionType, actionRef);
    existingTypes.add(type);
    created.push(n);
  };

  // Daily reminder (skip on rest day; stop once the daily goal is reached).
  if (!isRestDay && prefs.daily_reminder) {
    const t = todayStats(db, userId, today);
    const focusedMin = Math.floor(t.focused_seconds / 60);
    if (focusedMin < stats.daily_goal_minutes) {
      maybe('daily', prefs.daily_reminder, '每日学习提醒', `今日已专注 ${focusedMin} 分钟，目标 ${stats.daily_goal_minutes} 分钟。`, 'START_NOW', null);
    }
  }

  // Review due reminder.
  if (prefs.review_reminder) {
    const due = listDue(db, userId);
    if (due.length) {
      maybe('review', prefs.review_reminder, '复习到期提醒', `有 ${due.length} 个知识点待复习。`, 'VIEW_TASKS', null);
    }
  }

  // Streak reminder (not yet active today).
  if (prefs.streak_reminder && stats.streak_current > 0 && stats.last_activity_date !== today) {
    maybe('streak', prefs.streak_reminder, '连续学习提醒', `你已经连续学习 ${stats.streak_current} 天，今天也来一点吧。`, 'START_NOW', null);
  }

  return created;
}
