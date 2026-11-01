import Anthropic from '@anthropic-ai/sdk';
import { ModelRejectedError, ModelUnavailableError } from '@luaflow/assistant';
import type { AgentModel, ContentBlock, StepRequest, StepResult } from './model-port.js';
import { modelSupportsThinking } from './model-roster.js';

export interface AnthropicAgentModelOptions {
  apiKey: string;
  model: string;
  maxTokens?: number;
  /** For tests against a local stand-in. */
  baseURL?: string;
  /** For tests: answers requests without the network. */
  fetch?: typeof fetch;
}

/**
 * Claude through the Messages API with tools. The prompt tells the model to end with `finish_run`;
 * current models refuse forced tool choice, so a text-only turn gets a nudge from the loop and the
 * loop never trusts free text as the answer. Thinking blocks go back to the API unchanged.
 */
export class AnthropicAgentModel implements AgentModel {
  readonly provider = 'anthropic' as const;
  readonly isMock = false;
  readonly model: string;
  private readonly client: Anthropic;
  private readonly maxTokens: number;

  constructor(options: AnthropicAgentModelOptions) {
    this.model = options.model;
    // Thinking shares this budget, so leave room for it on top of the answer.
    this.maxTokens = options.maxTokens ?? 16_000;
    this.client = new Anthropic({
      apiKey: options.apiKey,
      maxRetries: 2,
      timeout: 60_000,
      ...(options.baseURL ? { baseURL: options.baseURL } : {}),
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  }

  async step(request: StepRequest): Promise<StepResult> {
    let response: Anthropic.Message;
    const useThinking = modelSupportsThinking(this.model, 'anthropic');
    const effort = request.thinkingEffort ?? 'medium';
    try {
      const params: Anthropic.MessageCreateParamsNonStreaming = {
        model: this.model,
        max_tokens: this.maxTokens,
        // Prompt caching: the shared rules carry their own breakpoint so any run with the same
        // tools reuses them, and the top-level breakpoint caches the whole conversation so far,
        // so each later step of this run re-reads its history at the cache-read rate.
        cache_control: { type: 'ephemeral' },
        ...(useThinking
          ? {
              // Opus/Sonnet 5.5 refuse disabling thinking; adaptive + effort is the supported path.
              thinking: { type: 'adaptive' as const },
              output_config: { effort },
            }
          : {}),
        system: [
          ...(request.sharedSystem
            ? [
                {
                  type: 'text' as const,
                  text: request.sharedSystem,
                  cache_control: { type: 'ephemeral' as const },
                },
              ]
            : []),
          { type: 'text' as const, text: request.system },
        ],
        messages: request.messages.map(toMessageParam),
        tools: request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.input_schema as Anthropic.Tool.InputSchema,
        })),
      };
      if (request.onText) {
        // Same request, streamed: text reaches the caller as it is written, and the finished
        // message (usage included) is read the same way as a plain call.
        const stream = this.client.messages.stream(params);
        stream.on('text', request.onText);
        response = await stream.finalMessage();
      } else {
        response = await this.client.messages.create(params);
      }
    } catch (error) {
      throw classify(error);
    }
    if (response.stop_reason === 'refusal') {
      throw new ModelRejectedError('The AI declined to continue this run.');
    }
    const content: ContentBlock[] = [];
    for (const block of response.content) {
      if (block.type === 'text') {
        content.push({ type: 'text', text: block.text });
      } else if (block.type === 'tool_use') {
        content.push({ type: 'tool_use', id: block.id, name: block.name, input: block.input });
      } else if (block.type === 'thinking' || block.type === 'redacted_thinking') {
        content.push({ type: 'opaque', value: block });
      }
    }
    return {
      content,
      stopReason: response.stop_reason,
      model: response.model,
      // input_tokens leaves out cache writes and reads; writes are billed above the input rate,
      // so they count as input here and are reported again for the surcharge.
      inputTokens: response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0),
      outputTokens: response.usage.output_tokens,
      cacheReadTokens: response.usage.cache_read_input_tokens ?? null,
      cacheWriteTokens: response.usage.cache_creation_input_tokens ?? null,
    };
  }
}

function toMessageParam(message: { role: 'user' | 'assistant'; content: ContentBlock[] }) {
  return {
    role: message.role,
    content: message.content.map((block): Anthropic.ContentBlockParam => {
      switch (block.type) {
        case 'opaque':
          return block.value as Anthropic.ContentBlockParam;
        case 'text':
          return { type: 'text', text: block.text };
        case 'tool_use':
          return { type: 'tool_use', id: block.id, name: block.name, input: block.input };
        case 'tool_result':
          return {
            type: 'tool_result',
            tool_use_id: block.tool_use_id,
            content: block.content,
            ...(block.is_error ? { is_error: true } : {}),
          };
      }
    }),
  };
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
    return new ModelRejectedError('The AI provider rejected the request.');
  }
  return new ModelRejectedError('The AI answer could not be read.');
}
