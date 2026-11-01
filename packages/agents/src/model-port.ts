import { z } from 'zod';

/** A content block as the Messages API shapes it; the mock produces the same shape. */
export type ContentBlock =
  | { type: 'text'; text: string }
  /** A provider block the loop does not read (thinking), passed back to the provider unchanged. */
  | { type: 'opaque'; value: unknown }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };

export interface ModelMessage {
  role: 'user' | 'assistant';
  content: ContentBlock[];
}

export interface ToolSpec {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export type ThinkingEffort = 'low' | 'medium' | 'high' | 'max';

export interface StepRequest {
  /** Rules identical across runs and studios; sent first and cached by providers that can. */
  sharedSystem?: string;
  /** This run's part of the system prompt (studio, scope, tools, caps). */
  system: string;
  messages: ModelMessage[];
  /** Every tool the agent may call this run, `finish_run` included. */
  tools: ToolSpec[];
  /**
   * Adaptive thinking effort for providers that support it. When set, Anthropic sends
   * `thinking: {type:'adaptive'}` and `output_config.effort`. Ignored by mock / unsupported models.
   */
  thinkingEffort?: ThinkingEffort;
  /**
   * Called with each piece of answer text as the provider writes it (shiplua chat streams it to
   * the terminal). The result is the same whole turn either way; the mock calls it once.
   */
  onText?: (delta: string) => void;
}

export interface StepResult {
  content: ContentBlock[];
  stopReason: string | null;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Prompt tokens served from the prompt cache, billed at the cache-read rate. */
  cacheReadTokens?: number | null;
  /** Prompt tokens written to the prompt cache; included in inputTokens, billed a bit above it. */
  cacheWriteTokens?: number | null;
}

/** One model turn of an agent run. Implementations never log prompt text. */
export interface AgentModel {
  readonly provider: 'anthropic' | 'mock';
  readonly model: string;
  /** True for the stand-in used without a provider; its runs are labelled as demo output. */
  readonly isMock: boolean;
  step(request: StepRequest): Promise<StepResult>;
}

/** The tool the model calls to end a run. Its input is the run's conclusion. */
export const FINISH_TOOL = 'finish_run';

/** Kept free of length constraints so it works as a tool schema; the service clips afterwards. */
export const FinishRunSchema = z.object({
  headline: z.string(),
  conclusion: z.string(),
  confidence: z.enum(['low', 'medium', 'high']),
  /** Work the agent would have proposed but may not, or did not, so a person can decide. */
  nextProposals: z.array(z.string()),
  /** Conversations only: a short title for the conversation, on the first answer. */
  title: z.string().optional(),
  /** Conversations only: the running notes that stand in for older messages. */
  notes: z.string().optional(),
  /** Refs of records the answer cites, in the order of its [1], [2] markers. */
  citations: z.array(z.string()).optional(),
});
export type FinishRun = z.infer<typeof FinishRunSchema>;

export const FINISH_TOOL_SPEC: ToolSpec = {
  name: FINISH_TOOL,
  description:
    'End the run with your conclusion. Call this once you have read enough to answer; the run ends immediately. The headline is one line a busy person reads first; the conclusion is a few short paragraphs in plain words that cite what you read (task numbers, release names, finding rules). Say how confident you are and why. Never present a correlation as a cause.',
  input_schema: {
    type: 'object',
    properties: {
      headline: { type: 'string', description: 'One line, at most 200 characters.' },
      conclusion: { type: 'string', description: 'Plain text, at most 4000 characters.' },
      confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
      nextProposals: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Work you would propose as tasks but did not (not allowed, or over the limit). Empty when there is none.',
      },
      citations: {
        type: 'array',
        items: { type: 'string' },
        description:
          'The records your answer relies on, as refs from tool results: "task:<number>", "release:<id>", "event:<id>", "finding:<id>", "experience:<id>" or the "ref" field of a metric. Mark each claim in the text with [1], [2]… in this order. Only cite what a tool returned in this run.',
      },
    },
    required: ['headline', 'conclusion', 'confidence', 'nextProposals'],
    additionalProperties: false,
  },
};

/** finish_run for a conversation answer: the same fields plus a title and running notes. */
export const CONVERSATION_FINISH_TOOL_SPEC: ToolSpec = {
  name: FINISH_TOOL,
  description:
    'Send your answer to the member and end this turn. Call it once you have read enough to answer. The conclusion is the full answer in GitHub-flavoured markdown (tables allowed), leading with the point and citing what you read. The headline is its first line in short.',
  input_schema: {
    type: 'object',
    properties: {
      headline: { type: 'string', description: 'One line, at most 200 characters.' },
      conclusion: {
        type: 'string',
        description:
          'The answer the member reads. GitHub-flavoured markdown (headings, lists, pipe tables, chart fences). Lead with the answer. At most 4000 characters.',
      },
      confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
      nextProposals: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Work you would propose but did not (not allowed, or over the limit). Empty when there is none.',
      },
      citations: {
        type: 'array',
        items: { type: 'string' },
        description:
          'The records your answer relies on, as refs from tool results: "task:<number>", "release:<id>", "event:<id>", "finding:<id>", "experience:<id>" or the "ref" field of a metric. Mark each claim in the text with [1], [2]… in this order. Only cite what a tool returned in this run.',
      },
      title: {
        type: 'string',
        description:
          'Only when asked for one: a title for the conversation, 2 to 6 words, naming its subject. No quotes, no trailing period.',
      },
      notes: {
        type: 'string',
        description:
          'The conversation notes, rewritten: decisions, facts, names and open questions worth keeping from the whole conversation so far, including the earlier notes. At most 1500 characters. They replace older messages the model no longer sees.',
      },
    },
    required: ['headline', 'conclusion', 'confidence', 'nextProposals', 'notes'],
    additionalProperties: false,
  },
};
