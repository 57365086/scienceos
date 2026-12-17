import type { Database } from '../db/database.js';
import { row } from '../db/database.js';
import {
  addNotification,
  addSubjectXp,
  awardXpTransaction,
  countXpByReason,
  ensureAchievement,
  getNotificationPreferences,
  getOrCreateUserStats,
  getSubjectStats,
  getUserAchievements,
  listAchievements,
  unlockAchievement,
  updateUserStats,
} from '../repos/gamification.repo.js';
import { localDateKey, nowIso, parseJson } from '../lib/util.js';
import type { Achievement, GamificationOverview, UserStats } from '../models/types.js';

const STREAK_MILESTONES = [1, 3, 7, 14, 30, 60, 100, 180, 365];

const ACHIEVEMENTS: Achievement[] = [
  { id: 'a-first', code: 'FIRST_STEP', title: '初入科学', description: '完成第一次学习活动', criterion: 'activity:1' },
  { id: 'a-streak3', code: 'STREAK_3', title: '三天热度', description: '连续学习 3 天', criterion: 'streak:3' },
  { id: 'a-streak7', code: 'STREAK_7', title: '一周坚持', description: '连续学习 7 天', criterion: 'streak:7' },
  { id: 'a-streak30', code: 'STREAK_30', title: '月度学霸', description: '连续学习 30 天', criterion: 'streak:30' },
  { id: 'a-xp100', code: 'XP_100', title: '百点积累', description: '累计获得 100 XP', criterion: 'xp:100' },
  { id: 'a-xp1000', code: 'XP_1000', title: '千点突破', description: '累计获得 1000 XP', criterion: 'xp:1000' },
  { id: 'a-review10', code: 'REVIEW_10', title: '记忆达人', description: '完成 10 次复习', criterion: 'review:10' },
  { id: 'a-focus10', code: 'FOCUS_10', title: '专注十次', description: '完成 10 个番茄任务', criterion: 'focus:10' },
];

export function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
}

export function xpForLevel(level: number): number {
  return (level - 1) * (level - 1) * 100;
}

function todayKey(): string {
  return localDateKey();
}

function yesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDateKey(d);
}

export function seedAchievements(db: Database): void {
  for (const a of ACHIEVEMENTS) ensureAchievement(db, a);
}

export function getStats(db: Database, userId: string): UserStats {
  return getOrCreateUserStats(db, userId);
}

export function awardXp(
  db: Database,
  userId: string,
  amount: number,
  reason: string,
  sourceType: string,
  sourceId: string,
  subjectId?: string
): { awarded: boolean; duplicate: boolean } {
  const stats = getOrCreateUserStats(db, userId);
  if (!stats.gamification_enabled) return { awarded: false, duplicate: false };
  const r = awardXpTransaction(db, userId, Math.max(0, Math.floor(amount)), reason, sourceType, sourceId);
  if (!r.awarded) return { awarded: false, duplicate: true };

  const newTotal = stats.xp_total + Math.floor(amount);
  const newLevel = levelForXp(newTotal);
  updateUserStats(db, userId, { xp_total: newTotal, level: newLevel });
  if (subjectId) addSubjectXp(db, userId, subjectId, Math.floor(amount));
  return { awarded: true, duplicate: false };
}

export interface RecordActivityInput {
  xp: number;
  reason: string;
  sourceType: string;
  sourceId: string;
  subjectId?: string;
  date?: string;
}

export function recordActivity(db: Database, userId: string, input: RecordActivityInput): { awarded: boolean } {
  const stats = getOrCreateUserStats(db, userId);
  if (!stats.gamification_enabled) return { awarded: false };

  const date = input.date ?? todayKey();
  const xp = Math.max(0, Math.floor(input.xp));
  const awarded = awardXp(db, userId, xp, input.reason, input.sourceType, input.sourceId, input.subjectId).awarded;
  if (!awarded) return { awarded: false };

  // Streak update (once per day).
  if (stats.last_activity_date !== date) {
    let streak = stats.streak_current;
    const frozenUntil = stats.streak_frozen_until?.slice(0, 10) ?? null;
    const frozen = !!frozenUntil && frozenUntil >= date;
    if (stats.last_activity_date === yesterdayKey() || frozen) {
      streak += 1;
    } else {
      streak = 1;
    }
    const best = Math.max(stats.streak_best, streak);
    updateUserStats(db, userId, {
      streak_current: streak,
      streak_best: best,
      last_activity_date: date,
      streak_frozen_until: frozen ? stats.streak_frozen_until : null,
    });

    if (STREAK_MILESTONES.includes(streak)) {
      addNotification(db, userId, 'streak', `连续学习 ${streak} 天！`, '坚持就是胜利，继续加油。', 'VIEW_TASKS', null);
    }
  }

  // Heatmap.
  const heatmap = parseJson<Record<string, number>>(stats.heatmap_json, {});
  heatmap[date] = (heatmap[date] ?? 0) + xp;
  updateUserStats(db, userId, { heatmap_json: JSON.stringify(heatmap) });

  // Achievements.
  checkAndUnlock(db, userId);

  return { awarded };
}

export function checkAndUnlock(db: Database, userId: string): Achievement[] {
  const stats = getOrCreateUserStats(db, userId);
  const unlockedIds = new Set(getUserAchievements(db, userId).map((u) => u.achievement_id));
  const all = listAchievements(db);
  const newly: Achievement[] = [];

  const counts = {
    review: countXpByReason(db, userId, '完成复习'),
    focus: countXpByReason(db, userId, '有效学习'),
    activity: (() => {
      const r = row<{ n: number }>(db, `SELECT COUNT(*) AS n FROM xp_transactions WHERE user_id = ?`, userId);
      return r?.n ?? 0;
    })(),
  };

  for (const a of all) {
    if (unlockedIds.has(a.id)) continue;
    if (evaluateCriterion(a.criterion, stats, counts)) {
      unlockAchievement(db, userId, a.id);
      if (getNotificationPreferences(db, userId).achievement_reminder) {
        addNotification(db, userId, 'achievement', `解锁成就：${a.title}`, a.description, null, null);
      }
      newly.push(a);
    }
  }
  return newly;
}

interface CriterionCounts {
  review: number;
  focus: number;
  activity: number;
}

function evaluateCriterion(criterion: string, stats: UserStats, counts: CriterionCounts): boolean {
  const [kind, valueStr] = criterion.split(':');
  const value = Number(valueStr);
  if (kind === 'xp') return stats.xp_total >= value;
  if (kind === 'streak') return stats.streak_current >= value;
  if (kind === 'activity') return counts.activity >= value;
  if (kind === 'review') return counts.review >= value;
  if (kind === 'focus') return counts.focus >= value;
  return false;
}

export function getOverview(db: Database, userId: string): GamificationOverview {
  seedAchievements(db);
  const stats = getOrCreateUserStats(db, userId);
  const unlocked = getUserAchievements(db, userId);
  const unlockedIds = new Set(unlocked.map((u) => u.achievement_id));
  const all = listAchievements(db);
  const unlockedList = all.filter((a) => unlockedIds.has(a.id));
  const lockedList = all.filter((a) => !unlockedIds.has(a.id));

  const subjects = getSubjectStats(db, userId).map((s) => {
    const subj = row(db, `SELECT name, code FROM subjects WHERE id = ?`, s.subject_id);
    return { ...s, subject_name: (subj as { name: string })?.name ?? s.subject_id, subject_code: (subj as { code: string })?.code ?? '' };
  });

  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const weeklyXp = sumXpSince(db, userId, weekStart.toISOString());
  const monthlyXp = sumXpSince(db, userId, monthStart.toISOString());

  const nextLevelXp = xpForLevel(stats.level + 1);
  const currentLevelXp = xpForLevel(stats.level);

  return {
    stats,
    progress_to_next_level: {
      current_xp: stats.xp_total,
      next_level_xp: nextLevelXp,
      percent: Math.min(100, Math.round(((stats.xp_total - currentLevelXp) / Math.max(1, nextLevelXp - currentLevelXp)) * 100)),
    },
    subject_stats: subjects,
    achievements: { unlocked: unlockedList, locked: lockedList },
    streak_milestones: STREAK_MILESTONES,
    weekly_challenge: { target_xp: 100, earned_xp: weeklyXp, percent: Math.min(100, Math.round((weeklyXp / 100) * 100)) },
    monthly_challenge: { target_xp: 400, earned_xp: monthlyXp, percent: Math.min(100, Math.round((monthlyXp / 400) * 100)) },
    heatmap: parseJson<Record<string, number>>(stats.heatmap_json, {}),
  };
}

function sumXpSince(db: Database, userId: string, since: string): number {
  const r = row<{ s: number }>(
    db,
    `SELECT COALESCE(SUM(amount), 0) AS s FROM xp_transactions WHERE user_id = ? AND created_at >= ?`,
    userId,
    since
  );
  return r?.s ?? 0;
}

// ---- settings / modes ----

export function setDailyGoal(db: Database, userId: string, minutes: number): void {
  updateUserStats(db, userId, { daily_goal_minutes: Math.max(1, Math.floor(minutes)) });
}

export function setGamificationEnabled(db: Database, userId: string, enabled: boolean): void {
  updateUserStats(db, userId, { gamification_enabled: enabled ? 1 : 0 });
}

export function freezeStreak(db: Database, userId: string): void {
  const stats = getOrCreateUserStats(db, userId);
  const d = new Date();
  d.setDate(d.getDate() + 1);
  updateUserStats(db, userId, {
    streak_frozen_until: localDateKey(d),
    streak_protection_used: stats.streak_protection_used + 1,
  });
}

export function setMode(db: Database, userId: string, mode: 'busy' | 'vacation' | 'normal', until?: string): void {
  const untilIso = until ?? null;
  if (mode === 'busy') updateUserStats(db, userId, { busy_until: untilIso });
  else if (mode === 'vacation') updateUserStats(db, userId, { vacation_until: untilIso });
  else updateUserStats(db, userId, { busy_until: null, vacation_until: null });
}
