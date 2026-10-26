import { z } from 'zod';

/**
 * What the model must return. Kept free of length and range constraints so it works as a
 * structured-output schema; the service trims and validates afterwards. Evidence entries are
 * the short reference codes given in the prompt (P, A, F12, X3, R1), resolved server-side.
 */
export const ModelPlanSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  sections: z.array(
    z.object({
      heading: z.string(),
      items: z.array(
        z.object({
          title: z.string(),
          detail: z.string(),
          why: z.string(),
          effort: z.enum(['small', 'medium', 'large']).nullable(),
          impact: z.enum(['low', 'medium', 'high']).nullable(),
          evidence: z.array(z.string()),
        }),
      ),
    }),
  ),
  playerMessage: z.string().nullable(),
  dataGaps: z.array(z.string()),
});
export type ModelPlan = z.infer<typeof ModelPlanSchema>;

export interface ModelRequest {
  system: string;
  user: string;
  /** Not sent to a real model; lets the demo stand-in shape a plausible, clearly fake answer. */
  hints: { task: string; refs: string[] };
}

export interface ModelResult {
  plan: ModelPlan;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

/** The language model behind the assistant. Implementations never log prompt text. */
export interface AssistantModel {
  readonly provider: 'anthropic' | 'mock';
  readonly model: string;
  /** True for the stand-in used without a provider; its answers are labelled as demo output. */
  readonly isMock: boolean;
  generate(request: ModelRequest): Promise<ModelResult>;
}

/** The request may succeed if tried again later (rate limit, overload, network). */
export class ModelUnavailableError extends Error {
  constructor(message = 'The AI provider is busy. ShipLua will try again shortly.') {
    super(message);
  }
}

/** Trying again will not help (bad key, refusal, unreadable answer). */
export class ModelRejectedError extends Error {}
