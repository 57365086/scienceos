import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Database } from '../db/database.js';
import { DEFAULT_USER_ID } from '../repos/user.repo.js';
import {
  getNotificationPreferences,
  listAchievements,
  listNotifications,
  updateNotificationPreferences,
  updateNotificationStatus,
} from '../repos/gamification.repo.js';
import {
  freezeStreak,
  getOverview,
  setDailyGoal,
  setGamificationEnabled,
  setMode,
} from '../services/gamification.service.js';
import { generateDueNotifications } from '../services/notification.service.js';
import { ApiError } from '../services/focus.service.js';
import type { RouteContext } from './courses.js';

const wrap =
  (ctx: RouteContext, fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

export function gamificationRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/overview', (_req, res) => res.json(getOverview(ctx.db, DEFAULT_USER_ID)));

  r.get('/achievements', (_req, res) => res.json(listAchievements(ctx.db)));

  r.patch('/settings', (req, res) => {
    const b = req.body ?? {};
    if (typeof b.daily_goal_minutes === 'number') setDailyGoal(ctx.db, DEFAULT_USER_ID, b.daily_goal_minutes);
    if (typeof b.gamification_enabled === 'boolean') setGamificationEnabled(ctx.db, DEFAULT_USER_ID, b.gamification_enabled);
    if (b.mode === 'busy' || b.mode === 'vacation' || b.mode === 'normal') {
      setMode(ctx.db, DEFAULT_USER_ID, b.mode, typeof b.until === 'string' ? b.until : undefined);
    }
    res.json(getOverview(ctx.db, DEFAULT_USER_ID));
  });

  r.post('/streak-freeze', (_req, res) => {
    freezeStreak(ctx.db, DEFAULT_USER_ID);
    res.json(getOverview(ctx.db, DEFAULT_USER_ID));
  });

  return r;
}

export function notificationsRouter(ctx: RouteContext): Router {
  const r = Router();

  r.get('/', (_req, res) => res.json(listNotifications(ctx.db, DEFAULT_USER_ID, 50)));

  r.get('/due', (_req, res) => res.json(generateDueNotifications(ctx.db, DEFAULT_USER_ID)));

  r.get('/preferences', (_req, res) => res.json(getNotificationPreferences(ctx.db, DEFAULT_USER_ID)));

  r.patch('/preferences', (req, res) => {
    const b = req.body ?? {};
    const patch: Parameters<typeof updateNotificationPreferences>[2] = {};
    if (typeof b.daily_reminder === 'boolean') patch.daily_reminder = b.daily_reminder ? 1 : 0;
    if (typeof b.review_reminder === 'boolean') patch.review_reminder = b.review_reminder ? 1 : 0;
    if (typeof b.streak_reminder === 'boolean') patch.streak_reminder = b.streak_reminder ? 1 : 0;
    if (typeof b.achievement_reminder === 'boolean') patch.achievement_reminder = b.achievement_reminder ? 1 : 0;
    if (typeof b.dnd === 'boolean') patch.dnd = b.dnd ? 1 : 0;
    if (typeof b.quiet_start === 'string') patch.quiet_start = b.quiet_start;
    if (typeof b.quiet_end === 'string') patch.quiet_end = b.quiet_end;
    if (Array.isArray(b.rest_days)) patch.rest_days_json = JSON.stringify(b.rest_days);
    updateNotificationPreferences(ctx.db, DEFAULT_USER_ID, patch);
    res.json(getNotificationPreferences(ctx.db, DEFAULT_USER_ID));
  });

  r.patch('/:id', (req, res) => {
    const status = (req.body as Record<string, unknown>)?.status as string | undefined;
    if (!['UNREAD', 'READ', 'DISMISSED'].includes(status ?? '')) {
      return res.status(400).json({ error: 'status must be UNREAD, READ, or DISMISSED' });
    }
    const ok = updateNotificationStatus(ctx.db, req.params.id as string, status as 'UNREAD' | 'READ' | 'DISMISSED');
    if (!ok) return res.status(404).json({ error: 'notification not found' });
    res.json({ id: req.params.id, status });
  });

  return r;
}
