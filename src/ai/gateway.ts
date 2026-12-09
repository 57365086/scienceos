// Unified AI Gateway (PART 12). Providers are swappable; the API key is read from
// the server environment and never exposed to the client.

export interface AiConfig {
  configured: boolean;
  provider: string;
  model: string;
  base_url: string;
  budget_tokens: number | null;
  key_source: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatResult {
  content: string;
  prompt_tokens: number | null;
  completion_tokens: number | null;
}

export class AiNotConfiguredError extends Error {
  constructor(message = 'AI Provider 未配置') {
    super(message);
    this.name = 'AiNotConfiguredError';
  }
}

export function getApiKey(): string {
  return process.env.SCIENCEOS_AI_API_KEY ?? process.env.OPENAI_API_KEY ?? '';
}

export function getAiConfig(): AiConfig {
  const apiKey = getApiKey();
  const baseUrl = (process.env.SCIENCEOS_AI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = process.env.SCIENCEOS_AI_MODEL ?? 'gpt-4o-mini';
  const budgetRaw = process.env.SCIENCEOS_AI_BUDGET_TOKENS;
  const budget_tokens = budgetRaw && Number.isFinite(Number(budgetRaw)) ? Number(budgetRaw) : null;
  return {
    configured: !!apiKey,
    provider: 'openai-compatible',
    model,
    base_url: baseUrl,
    budget_tokens,
    key_source: apiKey ? (process.env.SCIENCEOS_AI_API_KEY ? 'SCIENCEOS_AI_API_KEY' : 'OPENAI_API_KEY') : 'none',
  };
}

export async function chat(messages: ChatMessage[]): Promise<ChatResult> {
  const cfg = getAiConfig();
  const apiKey = getApiKey();
  if (!cfg.configured || !apiKey) {
    throw new AiNotConfiguredError();
  }
  const res = await fetch(`${cfg.base_url}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model: cfg.model, messages, temperature: 0.2 }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AI 接口返回 HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = json.choices?.[0]?.message?.content ?? '';
  return {
    content,
    prompt_tokens: json.usage?.prompt_tokens ?? null,
    completion_tokens: json.usage?.completion_tokens ?? null,
  };
}
