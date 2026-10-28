import { createAnthropicProvider } from './anthropic.mjs';
import { createMockProvider } from './mock.mjs';
import { createOpenAICompatibleProvider } from './openai-compatible.mjs';

/**
 * Build a provider from env + CLI flags. API keys are read only from the
 * environment — never from committed files.
 *
 * @param {{ provider?: string, model?: string }} opts
 */
export function createProvider(opts = {}) {
  const provider = (opts.provider ?? process.env.ROBLOXBENCH_PROVIDER ?? 'mock').toLowerCase();
  const model = opts.model ?? process.env.ROBLOXBENCH_MODEL ?? defaultModel(provider);

  if (provider === 'mock') {
    return createMockProvider({ model });
  }
  if (provider === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY is required for provider=anthropic');
    }
    return createAnthropicProvider({ apiKey, model });
  }
  if (provider === 'openai' || provider === 'openai-compatible') {
    const apiKey = process.env.OPENAI_API_KEY ?? process.env.ROBLOXBENCH_API_KEY;
    if (!apiKey) {
      throw new Error(
        'OPENAI_API_KEY (or ROBLOXBENCH_API_KEY) is required for OpenAI-compatible providers',
      );
    }
    const baseUrl =
      process.env.OPENAI_BASE_URL ??
      process.env.ROBLOXBENCH_BASE_URL ??
      'https://api.openai.com/v1';
    return createOpenAICompatibleProvider({ apiKey, model, baseUrl, id: provider });
  }
  throw new Error(
    `Unknown provider "${provider}". Use mock | anthropic | openai | openai-compatible.`,
  );
}

function defaultModel(provider) {
  switch (provider) {
    case 'anthropic':
      return process.env.ANTHROPIC_MODEL ?? 'claude-opus-4-5';
    case 'openai':
    case 'openai-compatible':
      return process.env.OPENAI_MODEL ?? 'gpt-4.1';
    default:
      return 'mock-gold';
  }
}
