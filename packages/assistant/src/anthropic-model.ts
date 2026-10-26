import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import {
  ModelPlanSchema,
  ModelRejectedError,
  ModelUnavailableError,
  type AssistantModel,
  type ModelRequest,
  type ModelResult,
} from './model-port.js';

export interface AnthropicModelOptions {
  apiKey: string;
  model: string;
  effort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
  /** For tests against a local stand-in. */
  baseURL?: string;
}

/**
 * Claude through the Messages API with structured output. No tools are offered, so the model
 * can only answer; it cannot read or change anything beyond the prompt it is given.
 */
export class AnthropicModel implements AssistantModel {
  readonly provider = 'anthropic' as const;
  readonly isMock = false;
  readonly model: string;
  private readonly client: Anthropic;
  private readonly effort: 'low' | 'medium' | 'high';
  private readonly maxTokens: number;

  constructor(options: AnthropicModelOptions) {
    this.model = options.model;
    this.effort = options.effort ?? 'medium';
    this.maxTokens = options.maxTokens ?? 16_000;
    this.client = new Anthropic({
      apiKey: options.apiKey,
      maxRetries: 2,
      timeout: 120_000,
      ...(options.baseURL ? { baseURL: options.baseURL } : {}),
    });
  }

  async generate(request: ModelRequest): Promise<ModelResult> {
    let response;
    try {
      response = await this.client.messages.parse({
        model: this.model,
        max_tokens: this.maxTokens,
        system: request.system,
        messages: [{ role: 'user', content: request.user }],
        output_config: { effort: this.effort, format: zodOutputFormat(ModelPlanSchema) },
      });
    } catch (error) {
      throw classify(error);
    }
    if (response.stop_reason === 'refusal') {
      throw new ModelRejectedError('The AI declined to answer this request.');
    }
    if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
      throw new ModelRejectedError('The AI answer was incomplete. Try a narrower question.');
    }
    return {
      plan: response.parsed_output,
      model: response.model,
      inputTokens: response.usage.input_tokens,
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
    // 529 overloaded and other 5xx without a dedicated class.
    if (typeof error.status === 'number' && error.status >= 500) {
      return new ModelUnavailableError();
    }
    return new ModelRejectedError('The AI provider rejected the request.');
  }
  return new ModelRejectedError('The AI answer could not be read.');
}
