import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ModelRejectedError, ModelUnavailableError } from '@luaflow/assistant';
import { z } from 'zod';
import { AI_REVIEW_CHECK_IDS } from './checks.js';
import type { ReviewScript } from './select.js';

/** What the model returns. No length limits here (structured output); validation trims. */
export const ReviewOutputSchema = z.object({
  summary: z.string(),
  findings: z.array(
    z.object({
      check: z.enum(AI_REVIEW_CHECK_IDS),
      severity: z.enum(['critical', 'high', 'medium', 'low']),
      confidence: z.enum(['high', 'medium', 'low']),
      title: z.string(),
      scriptPath: z.string(),
      line: z.number().int(),
      explanation: z.string(),
      fix: z.string(),
    }),
  ),
});
export type ReviewOutput = z.infer<typeof ReviewOutputSchema>;

/** Edits the model proposes for one measured problem. Validation decides which survive. */
export const FixOutputSchema = z.object({
  summary: z.string(),
  proposals: z.array(
    z.object({
      title: z.string(),
      why: z.string(),
      confidence: z.enum(['high', 'medium', 'low']),
      scriptPath: z.string(),
      line: z.number().int(),
      find: z.string(),
      replace: z.string(),
    }),
  ),
});
export type FixOutput = z.infer<typeof FixOutputSchema>;

export interface FixResult {
  output: FixOutput;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface ReviewRequest {
  system: string;
  user: string;
  /** Not sent to a real model; the demo stand-in reads them to cite real lines. */
  scripts: ReviewScript[];
}

export interface ReviewResult {
  output: ReviewOutput;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

/** The model behind AI review. Implementations never log the code or the prompt. */
export interface ReviewModel {
  readonly isMock: boolean;
  readonly model: string;
  review(request: ReviewRequest): Promise<ReviewResult>;
  /** Proposes edits for one problem; same request shape, different instructions and output. */
  suggestFixes(request: ReviewRequest): Promise<FixResult>;
}

export interface AnthropicReviewModelOptions {
  apiKey: string;
  model: string;
  maxTokens?: number;
  /** For tests against a local stand-in. */
  baseURL?: string;
}

/**
 * Claude with structured output and no tools: it can only read the prompt and answer, so code
 * that tries to instruct it can at worst change the words of a finding, which is validated.
 */
export class AnthropicReviewModel implements ReviewModel {
  readonly isMock = false;
  readonly model: string;
  private readonly client: Anthropic;
  private readonly maxTokens: number;

  constructor(options: AnthropicReviewModelOptions) {
    this.model = options.model;
    this.maxTokens = options.maxTokens ?? 32_000;
    this.client = new Anthropic({
      apiKey: options.apiKey,
      maxRetries: 2,
      timeout: 600_000,
      ...(options.baseURL ? { baseURL: options.baseURL } : {}),
    });
  }

  review(request: ReviewRequest): Promise<ReviewResult> {
    return this.ask(request, ReviewOutputSchema, 'review');
  }

  suggestFixes(request: ReviewRequest): Promise<FixResult> {
    return this.ask(request, FixOutputSchema, 'fix');
  }

  private async ask<T>(
    request: ReviewRequest,
    schema: z.ZodType<T>,
    what: 'review' | 'fix',
  ): Promise<{ output: T; model: string; inputTokens: number; outputTokens: number }> {
    const noun = what === 'review' ? 'The AI review' : 'The fix suggestion';
    let response;
    try {
      // Streamed: long code in, long answer out; avoids request timeouts.
      response = await this.client.messages
        .stream({
          model: this.model,
          max_tokens: this.maxTokens,
          thinking: { type: 'adaptive' },
          // Same system prompt for every review, so it is cached across studios.
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: request.user }],
          output_config: { effort: 'high', format: zodOutputFormat(schema) },
        })
        .finalMessage();
    } catch (error) {
      throw classify(error);
    }
    if (response.stop_reason === 'refusal') {
      throw new ModelRejectedError(
        what === 'review'
          ? 'The AI declined to review these scripts.'
          : 'The AI declined to suggest fixes for these scripts.',
      );
    }
    if (response.stop_reason === 'max_tokens') {
      throw new ModelRejectedError(`${noun} was cut off. Try again with fewer scripts.`);
    }
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    let parsed: T;
    try {
      parsed = schema.parse(JSON.parse(text));
    } catch {
      throw new ModelRejectedError(`${noun} could not be read.`);
    }
    return {
      output: parsed,
      model: response.model,
      // Metered as if uncached: cache writes and reads count at the full input rate.
      inputTokens:
        response.usage.input_tokens +
        (response.usage.cache_creation_input_tokens ?? 0) +
        (response.usage.cache_read_input_tokens ?? 0),
      outputTokens: response.usage.output_tokens,
    };
  }
}

function classify(error: unknown): Error {
  if (
    error instanceof Anthropic.RateLimitError ||
    error instanceof Anthropic.InternalServerError ||
    error instanceof Anthropic.APIConnectionError
  ) {
    return new ModelUnavailableError();
  }
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return new ModelRejectedError('The AI key on this server was not accepted.');
  }
  if (error instanceof Anthropic.APIError) {
    if (typeof error.status === 'number' && error.status >= 500) {
      return new ModelUnavailableError();
    }
    return new ModelRejectedError('The AI provider rejected the review request.');
  }
  return new ModelRejectedError('The AI review could not be read.');
}

const DEMO_PATTERNS: {
  pattern: RegExp;
  finding: Omit<ReviewOutput['findings'][number], 'scriptPath' | 'line'>;
}[] = [
  {
    pattern: /OnServerEvent/,
    finding: {
      check: 'security.unchecked-remote-args',
      severity: 'medium',
      confidence: 'low',
      title: 'Demo: remote handler arguments are not checked',
      explanation:
        'Demo finding written without an AI provider. A real review would read this handler and say which client values it trusts.',
      fix: 'Check each argument with typeof and range checks before using it.',
    },
  },
  {
    pattern: /:SetAsync\s*\(/,
    finding: {
      check: 'data.setasync-overwrite',
      severity: 'medium',
      confidence: 'low',
      title: 'Demo: SetAsync can overwrite newer data',
      explanation:
        'Demo finding written without an AI provider. SetAsync replaces the stored value without reading it, so a second server can overwrite newer progress.',
      fix: 'Use UpdateAsync and keep a session lock with the data.',
    },
  },
  {
    pattern: /Heartbeat:Connect|RenderStepped:Connect/,
    finding: {
      check: 'performance.heavy-per-frame',
      severity: 'low',
      confidence: 'low',
      title: 'Demo: work runs every frame',
      explanation:
        'Demo finding written without an AI provider. A real review would say whether this per-frame work is heavy enough to matter.',
      fix: 'Move work out of the frame loop or throttle it.',
    },
  },
];

/** Stand-in for development without a key. Its findings say they are demo output. */
export class MockReviewModel implements ReviewModel {
  readonly isMock = true;
  readonly model = 'demo';

  review(request: ReviewRequest): Promise<ReviewResult> {
    const findings: ReviewOutput['findings'] = [];
    for (const { pattern, finding } of DEMO_PATTERNS) {
      for (const script of request.scripts) {
        const index = script.lines.findIndex((l) => pattern.test(l));
        if (index >= 0) {
          findings.push({ ...finding, scriptPath: script.path, line: index + 1 });
          break;
        }
      }
    }
    return Promise.resolve({
      output: {
        summary: `Demo review of ${request.scripts.length} script${request.scripts.length === 1 ? '' : 's'}, written without an AI provider. Set ANTHROPIC_API_KEY for a real review.`,
        findings,
      },
      model: this.model,
      inputTokens: null,
      outputTokens: null,
    });
  }

  /** Proposes adding a short wait to the first tight loop it finds, labelled as a demo. */
  suggestFixes(request: ReviewRequest): Promise<FixResult> {
    const proposals: FixOutput['proposals'] = [];
    for (const script of request.scripts) {
      const index = script.lines.findIndex((l) => /^\s*while\s+true\s+do\s*$/.test(l));
      const line = script.lines[index];
      if (index < 0 || line === undefined) continue;
      const indent = /^\s*/.exec(line)?.[0] ?? '';
      if (script.lines.filter((l) => l === line).length !== 1) continue;
      proposals.push({
        title: 'Demo: give the loop a pause',
        why: 'Demo suggestion written without an AI provider. A loop with no wait can freeze or crash a client; a real run would read this loop and say whether it matters.',
        confidence: 'low',
        scriptPath: script.path,
        line: index + 1,
        find: line,
        replace: `${line}\n${indent}\ttask.wait()`,
      });
      break;
    }
    return Promise.resolve({
      output: {
        summary: `Demo suggestions for ${request.scripts.length} script${request.scripts.length === 1 ? '' : 's'}, written without an AI provider. Set ANTHROPIC_API_KEY for real ones.`,
        proposals,
      },
      model: this.model,
      inputTokens: null,
      outputTokens: null,
    });
  }
}

export interface ReviewModelSettings {
  provider: 'anthropic' | 'mock' | 'off';
  apiKey: string | null;
  model: string;
}

/** Same provider settings as the assistant. The demo stand-in never runs in production. */
export function createReviewModel(
  settings: ReviewModelSettings,
  nodeEnv: string,
): ReviewModel | null {
  if (settings.provider === 'off') {
    return null;
  }
  if (settings.provider === 'mock') {
    if (nodeEnv === 'production') {
      throw new Error('The demo review model cannot run in production.');
    }
    return new MockReviewModel();
  }
  if (!settings.apiKey) {
    throw new Error('ASSISTANT_PROVIDER=anthropic needs ANTHROPIC_API_KEY.');
  }
  return new AnthropicReviewModel({ apiKey: settings.apiKey, model: settings.model });
}
