import type { Database } from '../db/database.js';
import { getCourse, listCoursesWithFilters, listKnowledgePoints } from '../repos/course.repo.js';
import { parseJson } from '../lib/util.js';
import type { Confidence } from '../models/types.js';

export interface AnalysisSourceInput {
  title: string;
  description: string | null;
  pageTitles: string[];
  userText: string | null;
}

export interface ExtractedMatch {
  concept: string;
  matched_type: 'course' | 'knowledge_point';
  matched_id: string | null;
  matched_name: string;
  confidence: Confidence;
  explanation: string;
  evidence: string | null;
  source: string;
}

const RANK: Record<Confidence, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

function snippet(text: string, term: string): string {
  const i = text.indexOf(term);
  const start = Math.max(0, i - 12);
  const end = Math.min(text.length, i + term.length + 12);
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

/**
 * Match the given course text against the ScienceOS curriculum (courses + knowledge points).
 * This is deterministic text matching, NOT generated content: every match is a real
 * curriculum term found verbatim in the source, with its evidence snippet.
 */
export function analyzeContent(db: Database, input: AnalysisSourceInput): { matches: ExtractedMatch[] } {
  const courses = listCoursesWithFilters(db, { kind: 'CURRICULUM' });
  const kps = listKnowledgePoints(db);

  const best = new Map<string, ExtractedMatch>();

  const push = (m: ExtractedMatch) => {
    const key = `${m.matched_type}:${m.matched_id ?? m.matched_name}`;
    const existing = best.get(key);
    if (!existing || RANK[m.confidence] > RANK[existing.confidence]) {
      best.set(key, m);
    }
  };

  const sources: { source: string; text: string; confidence: 'HIGH' | 'MEDIUM' }[] = [
    { source: 'title', text: input.title ?? '', confidence: 'HIGH' },
    { source: 'description', text: input.description ?? '', confidence: 'MEDIUM' },
    { source: 'page_titles', text: (input.pageTitles ?? []).join('\n'), confidence: 'MEDIUM' },
    { source: 'user_text', text: input.userText ?? '', confidence: 'MEDIUM' },
  ];

  const sourceZh: Record<string, string> = {
    title: '标题',
    description: '简介',
    page_titles: '分P标题',
    user_text: '用户提供材料',
  };

  // Longest-first matching with span dedup so that e.g. 「微分」inside「偏微分方程」is not double-reported.
  const matchTermList = (
    src: { source: string; text: string; confidence: 'HIGH' | 'MEDIUM' },
    terms: { name: string; type: 'course' | 'knowledge_point'; id: string | null }[]
  ) => {
    const occupied: [number, number][] = [];
    const sorted = terms.slice().sort((a, b) => b.name.length - a.name.length);
    for (const term of sorted) {
      let idx = src.text.indexOf(term.name);
      while (idx !== -1) {
        const end = idx + term.name.length;
        const overlapped = occupied.some(([s, e]) => idx < e && s < end);
        if (!overlapped) {
          occupied.push([idx, end]);
          push({
            concept: term.name,
            matched_type: term.type,
            matched_id: term.id,
            matched_name: term.name,
            confidence: src.confidence,
            explanation: `在${sourceZh[src.source]}中直接出现${term.type === 'course' ? '课程名' : '知识点'}「${term.name}」`,
            evidence: snippet(src.text, term.name),
            source: src.source,
          });
        }
        idx = src.text.indexOf(term.name, idx + 1);
      }
    }
  };

  const courseTerms = courses.map((c) => ({ name: c.title, type: 'course' as const, id: c.id }));
  const kpTerms = kps.map((k) => ({ name: k.name, type: 'knowledge_point' as const, id: k.id }));

  for (const src of sources) {
    if (!src.text) continue;
    matchTermList(src, courseTerms);
    matchTermList(src, kpTerms);
  }

  // LOW-confidence "related suggestions": direct prerequisites of confident course matches.
  const addedLow = new Set<string>();
  for (const m of best.values()) {
    if (m.matched_type !== 'course' || m.confidence === 'LOW' || !m.matched_id) continue;
    const course = getCourse(db, m.matched_id);
    if (!course?.prerequisites_json) continue;
    const prereqIds = parseJson<string[]>(course.prerequisites_json, []);
    for (const pid of prereqIds) {
      const key = `course:${pid}`;
      if (addedLow.has(key)) continue;
      addedLow.add(key);
      const p = getCourse(db, pid);
      if (!p) continue;
      push({
        concept: p.title,
        matched_type: 'course',
        matched_id: p.id,
        matched_name: p.title,
        confidence: 'LOW',
        explanation: `先修关联建议（「${m.matched_name}」的先修课程）`,
        evidence: null,
        source: 'related',
      });
    }
  }

  return { matches: [...best.values()] };
}
