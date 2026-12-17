import { randomUUID } from 'node:crypto';

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(): string {
  return randomUUID();
}

export function clampInt(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Local calendar date as YYYY-MM-DD (not UTC), used for daily stats/streaks. */
export function localDateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Parse a JSON text column that may be null or invalid into `fallback`. */
export function parseJson<T>(text: string | null, fallback: T): T {
  if (text == null || text === '') return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}
