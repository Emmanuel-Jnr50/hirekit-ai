import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { optionalEnv, requireEnv } from '@/lib/env';

export type AIProvider = 'anthropic' | 'gemini';

export class AIConfigError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'AIConfigError';
    this.status = status;
  }
}

type RetryableError = Error & { status?: number; code?: string | number };

function isRetryableAIServiceError(error: unknown): boolean {
  const err = error as RetryableError;
  const status = err?.status;
  const code = err?.code;
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    code === 'UNAVAILABLE' ||
    code === 'RESOURCE_EXHAUSTED'
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withAIRetry<T>(operation: () => Promise<T>): Promise<T> {
  const delays = [1000, 2500]; // 3 attempts total, max ~3.5s extra.
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= delays.length || !isRetryableAIServiceError(error)) throw error;
      await sleep(delays[attempt]);
    }
  }
}

export function getAIProvider(): AIProvider {
  const raw = (optionalEnv('AI_PROVIDER') ?? 'anthropic').toLowerCase();
  if (raw === 'anthropic' || raw === 'claude') return 'anthropic';
  if (raw === 'gemini' || raw === 'google') return 'gemini';
  throw new AIConfigError(
    `Invalid AI_PROVIDER "${raw}". Use "anthropic" or "gemini".`,
    500,
  );
}

function getModel(provider: AIProvider): string {
  if (provider === 'gemini') {
    return optionalEnv('GEMINI_MODEL') ?? 'gemini-3.8-flash';
  }
  return optionalEnv('ANTHROPIC_MODEL') ?? 'claude-sonnet-4-20250514';
}

async function generateGeminiJSON(
  apiKey: string,
  model: string,
  system: string,
  prompt: string,
  maxTokens: number,
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey });
  const response = await withAIRetry(() =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: system,
        maxOutputTokens: maxTokens,
        temperature: 0,
        responseMimeType: 'application/json',
      },
    }),
  );
  const text = response.text;
  if (!text) throw new Error('Gemini returned an empty response.');
  return text;
}

export async function generateStructuredJSON<T>({
  system,
  prompt,
  maxTokens = 2500,
}: {
  system: string;
  prompt: string;
  maxTokens?: number;
}): Promise<string> {
  const provider = getAIProvider();
  const model = getModel(provider);

  if (provider === 'gemini') {
    const apiKey = requireEnv('GEMINI_API_KEY');

    const models = [model];
    const fallback = optionalEnv('GEMINI_FALLBACK_MODEL');
    if (fallback && fallback !== model) models.push(fallback);

    let lastError: unknown;
    for (const candidate of models) {
      try {
        return await generateGeminiJSON(apiKey, candidate, system, prompt, maxTokens);
      } catch (error) {
        lastError = error;
        if (!isRetryableAIServiceError(error)) throw error;
      }
    }
    throw lastError;
  }

  const apiKey = requireEnv('ANTHROPIC_API_KEY');
  const client = new Anthropic({ apiKey });
  const response = await withAIRetry(() =>
    client.messages.create({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: prompt }],
    }),
  );

  return response.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('\n');
}
