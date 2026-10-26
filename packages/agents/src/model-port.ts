import { z } from 'zod';

/** A content block as the Messages API shapes it; the mock produces the same shape. */
export type ContentBlock =
  | { type: 'text'; text: string }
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

export interface StepRequest {
  system: string;
  messages: ModelMessage[];
  /** Every tool the agent may call this run, `finish_run` included. */
  tools: ToolSpec[];
}

export interface StepResult {
  content: ContentBlock[];
  stopReason: string | null;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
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
    },
    required: ['headline', 'conclusion', 'confidence', 'nextProposals'],
    additionalProperties: false,
  },
};
