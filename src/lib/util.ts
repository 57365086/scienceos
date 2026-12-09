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

/** Parse a JSON text column that may be null or invalid into `fallback`. */
export function parseJson<T>(text: string | null, fallback: T): T {
  if (text == null || text === '') return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}
