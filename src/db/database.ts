import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { MIGRATIONS } from './schema.js';

export type Database = DatabaseSync;

/** Values accepted as SQL bind parameters by node:sqlite. */
export type SqlInput = null | number | bigint | string | Uint8Array;

export function openDatabase(filePath: string): Database {
  if (filePath !== ':memory:') {
    const dir = dirname(filePath);
    if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(filePath);

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  runMigrations(db);

  return db;
}

function runMigrations(db: Database): void {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`
  );

  const row = db.prepare(`SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations`).get() as {
    v: number;
  };
  const current = row?.v ?? 0;

  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    db.exec('BEGIN');
    try {
      for (const stmt of migration.statements) db.exec(stmt);
      db.prepare(`INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`).run(
        migration.version,
        migration.name,
        new Date().toISOString()
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

/** Convert a SQLite value into a plain JS value (Uint8Array -> string). */
export function normalizeValue(v: unknown): unknown {
  if (v instanceof Uint8Array) return new TextDecoder().decode(v);
  return v;
}

export function row<T>(db: Database, sql: string, ...params: SqlInput[]): T | undefined {
  const stmt = db.prepare(sql);
  const r = stmt.get(...params) as Record<string, unknown> | undefined;
  if (!r) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) out[k] = normalizeValue(v);
  return out as T;
}

export function rows<T>(db: Database, sql: string, ...params: SqlInput[]): T[] {
  const stmt = db.prepare(sql);
  const list = stmt.all(...params) as Record<string, unknown>[];
  return list.map((r) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) out[k] = normalizeValue(v);
    return out as T;
  });
}

export function run(
  db: Database,
  sql: string,
  ...params: SqlInput[]
): { changes: number | bigint; lastInsertRowid: number | bigint } {
  return db.prepare(sql).run(...params);
}
