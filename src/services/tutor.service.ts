import type { Database } from '../db/database.js';
import { retrieveContext, type RagContext } from './rag.service.js';
import { AiNotConfiguredError, chat, getAiConfig } from '../ai/gateway.js';
import { logAiCall, totalAiTokens } from '../repos/ai.repo.js';
import type { TutorAnswerTypeNote, TutorResponse } from '../models/types.js';

const LEVELS = ['BEGINNER', 'UNDERGRAD', 'MASTER', 'PHD'] as const;
type Level = (typeof LEVELS)[number];
const LEVEL_ZH: Record<Level, string> = {
  BEGINNER: '初学者',
  UNDERGRAD: '本科严谨',
  MASTER: '硕士高级',
  PHD: '博士研究级',
};

function composeFallbackAnswer(question: string, ctx: RagContext): string {
  const lines: string[] = ['【ScienceOS 知识库检索结果】'];
  if (ctx.knowledge_points.length) {
    lines.push('', '— 知识点 —');
    for (const kp of ctx.knowledge_points) {
      lines.push(`• ${kp.name}${kp.course_name ? `（${kp.course_name}）` : ''}`);
      if (kp.definition) lines.push(`  定义：${kp.definition}`);
      if (kp.formula_latex) lines.push(`  公式：${kp.formula_latex}`);
    }
  }
  if (ctx.courses.length) {
    lines.push('', '— 课程 —');
    for (const c of ctx.courses) {
      lines.push(`• ${c.name}（${c.academic_level ?? '未分层级'}${c.category ? ' · ' + c.category : ''}）`);
      if (c.prerequisites.length) lines.push(`  先修：${c.prerequisites.join('、')}`);
      if (c.next_knowledge.length) lines.push(`  后续：${c.next_knowledge.join('、')}`);
    }
  }
  if (ctx.cross_links.length) {
    lines.push('', '— 跨学科联系 —');
    for (const x of ctx.cross_links) {
      lines.push(`• ${x.source_name} → ${x.target_name}${x.explanation ? '：' + x.explanation : ''}`);
    }
  }
  if (!ctx.knowledge_points.length && !ctx.courses.length && !ctx.cross_links.length) {
    lines.push('未在 ScienceOS 知识库中找到与问题直接相关的内容。');
  }
  return lines.join('\n');
}

function buildAnswerTypeNotes(ctx: RagContext): TutorAnswerTypeNote[] {
  const notes: TutorAnswerTypeNote[] = [];
  if (ctx.knowledge_points.length) {
    notes.push({ kind: 'verified_fact', label: '已验证事实', detail: '知识点定义/公式来自 ScienceOS 已收录内容。' });
  }
  if (ctx.courses.length) {
    notes.push({ kind: 'reasonable_inference', label: '合理推断', detail: '先修/后续关系为课程树结构性关系，请结合自身情况判断。' });
  }
  if (ctx.cross_links.length) {
    notes.push({ kind: 'model_assumption', label: '模型假设', detail: '跨学科联系为方法论映射（如数学工具应用于物理/化学）。' });
  }
  if (!ctx.knowledge_points.length && !ctx.courses.length) {
    notes.push({ kind: 'open_question', label: '开放研究问题', detail: '知识库未直接覆盖该问题，建议补充材料或配置 AI Provider。' });
  }
  return notes;
}

function buildSystemPrompt(ctx: RagContext, level: Level): string {
  const kp = ctx.knowledge_points
    .map((k) => `- 知识点「${k.name}」：定义=${k.definition ?? '—'} 公式=${k.formula_latex ?? '—'}`)
    .join('\n');
  const courses = ctx.courses
    .map((c) => `- 课程「${c.name}」（${c.academic_level ?? ''}）：先修=${c.prerequisites.join('、') || '—'} 后续=${c.next_knowledge.join('、') || '—'}`)
    .join('\n');
  const cross = ctx.cross_links
    .map((x) => `- ${x.source_name} → ${x.target_name}（${x.relation_type}）：${x.explanation ?? ''}`)
    .join('\n');
  return [
    `你是 ScienceOS 的 AI 科学导师。请以「${LEVEL_ZH[level]}」的深度回答用户问题。`,
    '',
    '以下是检索到的 ScienceOS 知识库内容（RAG 上下文）：',
    '',
    '【知识点】',
    kp || '（无）',
    '',
    '【课程】',
    courses || '（无）',
    '',
    '【跨学科联系】',
    cross || '（无）',
    '',
    '要求：',
    '1. 仅依据上述内容回答，不得编造论文、页码、公式、实验结果或参考文献。',
    '2. 明确区分：已验证事实、数学推论、模型假设、合理推断、开放研究问题。',
    '3. 若知识库内容不足以回答，请如实说明，不要凭空补充。',
  ].join('\n');
}

export interface TutorOptions {
  level?: string;
  course_id?: string;
}

export async function tutor(db: Database, question: string, options: TutorOptions = {}): Promise<TutorResponse> {
  const level: Level = options.level && (LEVELS as readonly string[]).includes(options.level)
    ? (options.level as Level)
    : 'UNDERGRAD';
  const ctx = retrieveContext(db, question, options.course_id);
  const cfg = getAiConfig();

  let answerText: string;
  let provider = 'fallback';
  let llmUsed = false;
  let status: 'SUCCESS' | 'FALLBACK' | 'ERROR' = 'FALLBACK';
  let errorMsg: string | null = null;
  let promptTokens: number | null = null;
  let completionTokens: number | null = null;
  const started = Date.now();

  if (cfg.configured) {
    provider = cfg.provider;
    const used = totalAiTokens(db);
    const total = used.prompt + used.completion;
    if (cfg.budget_tokens != null && total >= cfg.budget_tokens) {
      errorMsg = `AI 预算已用尽（${total}/${cfg.budget_tokens} tokens）`;
      status = 'ERROR';
      answerText = composeFallbackAnswer(question, ctx);
    } else {
      try {
        const r = await chat([
          { role: 'system', content: buildSystemPrompt(ctx, level) },
          { role: 'user', content: `问题：${question}` },
        ]);
        answerText = r.content;
        provider = cfg.provider;
        llmUsed = true;
        status = 'SUCCESS';
        promptTokens = r.prompt_tokens;
        completionTokens = r.completion_tokens;
      } catch (e) {
        if (e instanceof AiNotConfiguredError) {
          answerText = composeFallbackAnswer(question, ctx);
          status = 'FALLBACK';
        } else {
          errorMsg = e instanceof Error ? e.message : String(e);
          status = 'ERROR';
          answerText = composeFallbackAnswer(question, ctx);
        }
      }
    }
  } else {
    answerText = composeFallbackAnswer(question, ctx);
    status = 'FALLBACK';
  }

  const latencyMs = Date.now() - started;
  logAiCall(db, {
    provider,
    model: cfg.configured ? cfg.model : null,
    status,
    input_summary: question.slice(0, 200),
    output_summary: answerText.slice(0, 200),
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    latency_ms: latencyMs,
    error: errorMsg,
  });

  const disclaimer = llmUsed
    ? '本回答由 AI 基于 ScienceOS 知识库检索内容生成，可能包含模型推断；请以知识库与教材为准，关键结论请自行核实。'
    : status === 'ERROR'
      ? `AI 调用未成功（${errorMsg ?? '未知错误'}），本回答由知识库检索直接生成（未使用大模型），仅基于 ScienceOS 已收录内容，不编造论文/页码/实验结果/参考文献。`
      : '当前未配置 AI Provider，本回答由知识库检索直接生成（未调用大模型），仅基于 ScienceOS 已收录内容，不编造论文/页码/实验结果/参考文献。';

  return {
    question,
    level: LEVEL_ZH[level],
    provider,
    llm_used: llmUsed,
    answer_text: answerText,
    knowledge_points: ctx.knowledge_points,
    courses: ctx.courses,
    cross_links: ctx.cross_links,
    answer_type_notes: buildAnswerTypeNotes(ctx),
    disclaimer,
  };
}
