import type { Database } from '../db/database.js';
import { row, rows, run, type SqlInput } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type {
  Achievement,
  Notification,
  NotificationPreferences,
  SubjectStats,
  UserAchievement,
  UserStats,
  XpTransaction,
} from '../models/types.js';

const DEFAULT_MASTERY = '{}';

export function getOrCreateUserStats(db: Database, userId: string): UserStats {
  const existing = row<UserStats>(db, `SELECT * FROM user_stats WHERE user_id = ?`, userId);
  if (existing) return existing;
  const stats: UserStats = {
    user_id: userId,
    xp_total: 0,
    level: 1,
    streak_current: 0,
    streak_best: 0,
    streak_protection_used: 0,
    streak_frozen_until: null,
    daily_goal_minutes: 30,
    gamification_enabled: 1,
    busy_until: null,
    vacation_until: null,
    last_activity_date: null,
    heatmap_json: '{}',
    updated_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO user_stats (user_id, xp_total, level, streak_current, streak_best, streak_protection_used,
       streak_frozen_until, daily_goal_minutes, gamification_enabled, busy_until, vacation_until, last_activity_date, heatmap_json, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    stats.user_id,
    stats.xp_total,
    stats.level,
    stats.streak_current,
    stats.streak_best,
    stats.streak_protection_used,
    stats.streak_frozen_until,
    stats.daily_goal_minutes,
    stats.gamification_enabled,
    stats.busy_until,
    stats.vacation_until,
    stats.last_activity_date,
    stats.heatmap_json,
    stats.updated_at
  );
  return stats;
}

export interface UserStatsPatch {
  xp_total?: number;
  level?: number;
  streak_current?: number;
  streak_best?: number;
  streak_protection_used?: number;
  streak_frozen_until?: string | null;
  daily_goal_minutes?: number;
  gamification_enabled?: number;
  busy_until?: string | null;
  vacation_until?: string | null;
  last_activity_date?: string | null;
  heatmap_json?: string;
}

export function updateUserStats(db: Database, userId: string, patch: UserStatsPatch): void {
  const sets: string[] = [];
  const params: SqlInput[] = [];
  const add = (col: string, v: SqlInput) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  (Object.keys(patch) as (keyof UserStatsPatch)[]).forEach((k) => {
    const v = patch[k];
    if (v !== undefined) add(k, v);
  });
  if (sets.length === 0) return;
  add('updated_at', nowIso());
  run(db, `UPDATE user_stats SET ${sets.join(', ')} WHERE user_id = ?`, ...params, userId);
}

export function awardXpTransaction(
  db: Database,
  userId: string,
  amount: number,
  reason: string,
  sourceType: string,
  sourceId: string
): { awarded: boolean } {
  // Anti-cheat: unique (user, source_type, source_id) prevents double awarding.
  const tx: XpTransaction = {
    id: newId(),
    user_id: userId,
    amount,
    reason,
    source_type: sourceType,
    source_id: sourceId,
    created_at: nowIso(),
  };
  try {
    run(
      db,
      `INSERT INTO xp_transactions (id, user_id, amount, reason, source_type, source_id, created_at)
       VALUES (?,?,?,?,?,?,?)`,
      tx.id,
      tx.user_id,
      tx.amount,
      tx.reason,
      tx.source_type,
      tx.source_id,
      tx.created_at
    );
    return { awarded: true };
  } catch {
    return { awarded: false }; // duplicate
  }
}

export function addSubjectXp(db: Database, userId: string, subjectId: string, amount: number): void {
  const existing = row<SubjectStats>(
    db,
    `SELECT * FROM subject_stats WHERE user_id = ? AND subject_id = ?`,
    userId,
    subjectId
  );
  if (existing) {
    run(
      db,
      `UPDATE subject_stats SET xp = xp + ?, level = CAST(FLOOR(SQRT((xp + ?) / 50.0)) + 1 AS INTEGER)
       WHERE user_id = ? AND subject_id = ?`,
      amount,
      amount,
      userId,
      subjectId
    );
  } else {
    run(
      db,
      `INSERT INTO subject_stats (user_id, subject_id, xp, level) VALUES (?, ?, ?, 1)`,
      userId,
      subjectId,
      amount
    );
  }
}

export function getSubjectStats(db: Database, userId: string): SubjectStats[] {
  return rows<SubjectStats>(db, `SELECT * FROM subject_stats WHERE user_id = ? ORDER BY xp DESC`, userId);
}

export function listAchievements(db: Database): Achievement[] {
  return rows<Achievement>(db, `SELECT * FROM achievements ORDER BY id ASC`);
}

export function ensureAchievement(db: Database, a: Achievement): void {
  run(
    db,
    `INSERT INTO achievements (id, code, title, description, criterion) VALUES (?,?,?,?,?)
     ON CONFLICT(id) DO NOTHING`,
    a.id,
    a.code,
    a.title,
    a.description,
    a.criterion
  );
}

export function getUserAchievements(db: Database, userId: string): UserAchievement[] {
  return rows<UserAchievement>(
    db,
    `SELECT * FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at ASC`,
    userId
  );
}

export function unlockAchievement(db: Database, userId: string, achievementId: string): boolean {
  const now = nowIso();
  try {
    run(
      db,
      `INSERT INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?,?,?)
       ON CONFLICT(user_id, achievement_id) DO NOTHING`,
      userId,
      achievementId,
      now
    );
    return true;
  } catch {
    return false;
  }
}

export function listXpTransactions(db: Database, userId: string, since?: string): XpTransaction[] {
  if (since) {
    return rows<XpTransaction>(
      db,
      `SELECT * FROM xp_transactions WHERE user_id = ? AND created_at >= ? ORDER BY created_at ASC`,
      userId,
      since
    );
  }
  return rows<XpTransaction>(db, `SELECT * FROM xp_transactions WHERE user_id = ? ORDER BY created_at ASC`, userId);
}

export function countXpByReason(db: Database, userId: string, reasonLike: string): number {
  const r = row<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM xp_transactions WHERE user_id = ? AND reason LIKE ?`,
    userId,
    `%${reasonLike}%`
  );
  return r?.n ?? 0;
}

// ---- notifications ----

export function addNotification(
  db: Database,
  userId: string,
  type: string,
  title: string,
  body: string | null,
  actionType: string | null,
  actionRef: string | null
): Notification {
  const n: Notification = {
    id: newId(),
    user_id: userId,
    type,
    title,
    body,
    action_type: actionType,
    action_ref: actionRef,
    status: 'UNREAD',
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO notifications (id, user_id, type, title, body, action_type, action_ref, status, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    n.id,
    n.user_id,
    n.type,
    n.title,
    n.body,
    n.action_type,
    n.action_ref,
    n.status,
    n.created_at
  );
  return n;
}

export function listNotifications(db: Database, userId: string, limit = 50): Notification[] {
  return rows<Notification>(
    db,
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    userId,
    limit
  );
}

export function updateNotificationStatus(db: Database, id: string, status: Notification['status']): boolean {
  const r = run(db, `UPDATE notifications SET status = ? WHERE id = ?`, status, id);
  return r.changes > 0;
}

export function getNotificationPreferences(db: Database, userId: string): NotificationPreferences {
  const existing = row<NotificationPreferences>(db, `SELECT * FROM notification_preferences WHERE user_id = ?`, userId);
  if (existing) return existing;
  const prefs: NotificationPreferences = {
    user_id: userId,
    daily_reminder: 1,
    review_reminder: 1,
    streak_reminder: 1,
    achievement_reminder: 1,
    quiet_start: null,
    quiet_end: null,
    dnd: 0,
    rest_days_json: '[]',
  };
  run(
    db,
    `INSERT INTO notification_preferences (user_id, daily_reminder, review_reminder, streak_reminder, achievement_reminder, quiet_start, quiet_end, dnd, rest_days_json)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    prefs.user_id,
    prefs.daily_reminder,
    prefs.review_reminder,
    prefs.streak_reminder,
    prefs.achievement_reminder,
    prefs.quiet_start,
    prefs.quiet_end,
    prefs.dnd,
    prefs.rest_days_json
  );
  return prefs;
}

export interface NotificationPrefsPatch {
  daily_reminder?: number;
  review_reminder?: number;
  streak_reminder?: number;
  achievement_reminder?: number;
  quiet_start?: string | null;
  quiet_end?: string | null;
  dnd?: number;
  rest_days_json?: string;
}

export function updateNotificationPreferences(db: Database, userId: string, patch: NotificationPrefsPatch): void {
  getNotificationPreferences(db, userId);
  const sets: string[] = [];
  const params: SqlInput[] = [];
  (Object.keys(patch) as (keyof NotificationPrefsPatch)[]).forEach((k) => {
    const v = patch[k];
    if (v !== undefined) {
      sets.push(`${k} = ?`);
      params.push(v);
    }
  });
  if (sets.length === 0) return;
  run(db, `UPDATE notification_preferences SET ${sets.join(', ')} WHERE user_id = ?`, ...params, userId);
}
