import type { Database } from '../db/database.js';
import { row, rows, run } from '../db/database.js';
import { nowIso, newId } from '../lib/util.js';
import type { AiCall } from '../models/types.js';

export interface LogAiCallInput {
  provider: string;
  model: string | null;
  status: AiCall['status'];
  input_summary: string | null;
  output_summary: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  latency_ms: number | null;
  error: string | null;
}

export function logAiCall(db: Database, input: LogAiCallInput): AiCall {
  const call: AiCall = {
    id: newId(),
    provider: input.provider,
    model: input.model,
    status: input.status,
    input_summary: input.input_summary,
    output_summary: input.output_summary,
    prompt_tokens: input.prompt_tokens,
    completion_tokens: input.completion_tokens,
    latency_ms: input.latency_ms,
    error: input.error,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO ai_calls (id, provider, model, status, input_summary, output_summary, prompt_tokens, completion_tokens, latency_ms, error, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    call.id,
    call.provider,
    call.model,
    call.status,
    call.input_summary,
    call.output_summary,
    call.prompt_tokens,
    call.completion_tokens,
    call.latency_ms,
    call.error,
    call.created_at
  );
  return call;
}

export function listAiCalls(db: Database, limit = 50): AiCall[] {
  return rows<AiCall>(db, `SELECT * FROM ai_calls ORDER BY created_at DESC LIMIT ?`, limit);
}

export function totalAiTokens(db: Database): { prompt: number; completion: number } {
  const r = row<{ p: number; c: number }>(
    db,
    `SELECT COALESCE(SUM(prompt_tokens), 0) AS p, COALESCE(SUM(completion_tokens), 0) AS c FROM ai_calls`
  );
  return { prompt: r?.p ?? 0, completion: r?.c ?? 0 };
}
