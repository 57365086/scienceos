import { ApiError } from './focus.service.js';
import type { OpenAlexPaper } from '../models/types.js';

/**
 * Normalize a DOI or DOI URL into bare form (e.g. 10.1000/xyz).
 * Throws 400 for empty or malformed input.
 */
export function normalizeDoi(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) throw new ApiError(400, 'doi is required');
  let doi = input.trim();
  doi = doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  doi = doi.replace(/^doi:\s*/i, '');
  doi = doi.replace(/[?#].*$/, '').trim();
  if (!/^10\.\d{4,9}\/\S+$/.test(doi)) throw new ApiError(400, 'invalid DOI format');
  return doi;
}

function reconstructAbstract(invertedIndex: unknown): string | null {
  if (!invertedIndex || typeof invertedIndex !== 'object' || Array.isArray(invertedIndex)) return null;
  const positions: string[] = [];
  for (const [word, posList] of Object.entries(invertedIndex as Record<string, unknown>)) {
    if (!Array.isArray(posList)) continue;
    for (const pos of posList) {
      if (typeof pos === 'number' && Number.isInteger(pos) && pos >= 0) positions[pos] = word;
    }
  }
  if (positions.length === 0) return null;
  const text = positions.filter((w) => w !== undefined).join(' ').trim();
  return text || null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Look up a single work on OpenAlex by DOI and normalize its metadata. */
export async function lookupOpenAlexByDoi(inputDoi: unknown): Promise<OpenAlexPaper> {
  const doi = normalizeDoi(inputDoi);
  const base = (process.env.SCIENCEOS_OPENALEX_BASE_URL || 'https://api.openalex.org').replace(/\/+$/, '');
  const encodedDoi = doi.split('/').map((part) => encodeURIComponent(part)).join('/');
  const url = `${base}/works/doi:${encodedDoi}`;
  const timeoutMs = Number(process.env.SCIENCEOS_OPENALEX_TIMEOUT_MS) || 10000;

  let res: globalThis.Response;
  try {
    res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ScienceOS/1.0 (open-source literature metadata lookup; mailto:scienceos@example.invalid)',
      },
      signal: AbortSignal.timeout(Math.max(500, timeoutMs)),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApiError(502, `OpenAlex request failed: ${msg}`);
  }

  if (res.status === 404) throw new ApiError(404, 'OpenAlex work not found for this DOI');
  if (!res.ok) throw new ApiError(502, `OpenAlex returned HTTP ${res.status}`);

  let raw: unknown;
  try {
    raw = await res.json();
  } catch {
    throw new ApiError(502, 'OpenAlex returned invalid JSON');
  }
  const work = asRecord(raw);
  if (!work || typeof work.display_name !== 'string' || !work.display_name.trim()) {
    throw new ApiError(502, 'OpenAlex response is missing work title');
  }

  const authorships = Array.isArray(work.authorships) ? work.authorships : [];
  const authors: string[] = [];
  for (const a of authorships) {
    const author = asRecord(asRecord(a)?.author);
    const name = author && typeof author.display_name === 'string' ? author.display_name.trim() : '';
    if (name && !authors.includes(name)) authors.push(name);
  }

  const primaryLocation = asRecord(work.primary_location);
  const source = asRecord(primaryLocation?.source);
  const journal = typeof source?.display_name === 'string' && source.display_name.trim() ? source.display_name.trim() : null;
  const landing = typeof primaryLocation?.landing_page_url === 'string' ? primaryLocation.landing_page_url : null;

  let resultDoi = doi;
  if (typeof work.doi === 'string' && work.doi.trim()) {
    resultDoi = work.doi.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  }
  const urlFromDoi = resultDoi ? `https://doi.org/${resultDoi}` : null;

  const yearRaw = work.publication_year;
  const year = typeof yearRaw === 'number' && Number.isFinite(yearRaw) ? yearRaw : null;
  const citedRaw = work.cited_by_count;
  const citedByCount = typeof citedRaw === 'number' && Number.isFinite(citedRaw) ? citedRaw : null;

  return {
    title: work.display_name.trim(),
    authors: authors.length ? authors.join(', ') : null,
    year,
    journal,
    doi: resultDoi,
    url: urlFromDoi ?? landing,
    abstract: reconstructAbstract(work.abstract_inverted_index),
    openalex_id: typeof work.id === 'string' ? work.id : null,
    cited_by_count: citedByCount,
  };
}
