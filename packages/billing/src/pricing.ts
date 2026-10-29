import { z } from 'zod';
/**
 * Provider list prices in US dollars per million tokens, from Anthropic's model documentation
 * and prompt caching pages (checked 2026-10-27). Cache reads are 0.1x input by default and 0.05x
 * on Opus 5.5 and Sonnet 5.5; where our source gives no cache-read price, cache reads are priced
 * at the input rate. Five-minute cache writes cost 1.25x input. Unknown models are priced at the most expensive known rate so a new model can
 * never run below cost by accident.
 */
interface ModelRate {
  input: number;
  output: number;
  cacheRead: number;
}

const RATES: Record<string, ModelRate> = {
  'claude-fable-5-1': { input: 10, output: 50, cacheRead: 0.25 },
  'claude-fable-5': { input: 10, output: 50, cacheRead: 1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 5 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  // Up to 100K prompt tokens; longer prompts use HAIKU_LONG below.
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

const FALLBACK: ModelRate = { input: 10, output: 50, cacheRead: 1 };
const HAIKU_LONG: ModelRate = { input: 0.5, output: 2.5, cacheRead: 0.05 };
/** Five-minute cache writes cost this much more than plain input. */
const CACHE_WRITE_SURCHARGE = 0.25;

export function rateFor(model: string, peakPromptTokens = 0): ModelRate {
  // Dated ids ("claude-opus-5-5-20261001") and "[1m]" suffixes price as their alias.
  const base = model.replace(/\[.*\]$/, '').replace(/-\d{8}$/, '');
  if (base === 'claude-haiku-5-5' && peakPromptTokens > 100_000) return HAIKU_LONG;
  const configured = z
    .record(
      z.string(),
      z
        .object({
          input: z.number().finite().nonnegative(),
          output: z.number().finite().nonnegative(),
          cacheRead: z.number().finite().nonnegative(),
        })
        .strict(),
    )
    .parse(JSON.parse(process.env.AI_MODEL_RATES || '{}'));
  return configured[base] ?? RATES[base] ?? FALLBACK;
}

export interface MeteredUsage {
  provider: 'anthropic' | 'mock';
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  /** Cache writes; already counted in inputTokens, charged the write surcharge on top. */
  cacheWriteTokens?: number;
  /** The largest single prompt in the job, for models priced by prompt length. */
  peakInputTokens?: number;
}

/** Provider list cost in millionths of a dollar. Mock runs cost nothing. */
export function costMicros(usage: MeteredUsage): number {
  if (usage.provider === 'mock') return 0;
  const rate = rateFor(usage.model, usage.peakInputTokens ?? 0);
  const micros =
    usage.inputTokens * rate.input +
    usage.outputTokens * rate.output +
    (usage.cacheReadTokens ?? 0) * rate.cacheRead +
    (usage.cacheWriteTokens ?? 0) * rate.input * CACHE_WRITE_SURCHARGE;
  // tokens × $/MTok = micro-dollars.
  return Math.ceil(micros);
}

/**
 * Credits for a job: list cost times the markup (covers hosting, retries and payment fees),
 * in cents, rounded up. Any paid job costs at least one credit.
 */
export function creditsFor(micros: number, markup: number): number {
  if (micros <= 0) return 0;
  return Math.max(1, Math.ceil((micros * markup) / 10_000));
}

export type MeterPurpose =
  'agent_run' | 'conversation' | 'assistant_run' | 'ai_review' | 'ai_fix' | 'cli_chat';

/**
 * Credits held before a job starts. Each covers the job's step and token caps at Opus 5.5 rates;
 * the measured cost is charged afterwards and the rest released. Shown to members as the
 * "up to" estimate before they start a job.
 */
export const HOLD_CREDITS: Record<MeterPurpose, number> = {
  conversation: 40,
  agent_run: 60,
  assistant_run: 20,
  ai_review: 80,
  ai_fix: 80,
  cli_chat: 30,
};

export const PURPOSE_LABEL: Record<MeterPurpose, string> = {
  conversation: 'Assistant reply',
  agent_run: 'Agent run',
  assistant_run: 'Experience assistant',
  ai_review: 'AI code review',
  ai_fix: 'AI fix suggestions',
  cli_chat: 'shiplua chat',
};
