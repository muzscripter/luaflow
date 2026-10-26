import { AnthropicModel } from './anthropic-model.js';
import { MockAssistantModel } from './mock-model.js';
import type { AssistantModel } from './model-port.js';

export interface AssistantModelSettings {
  provider: 'anthropic' | 'mock' | 'off';
  apiKey: string | null;
  model: string;
}

/** Picks the model from configuration. The demo stand-in never runs in production. */
export function createAssistantModel(
  settings: AssistantModelSettings,
  nodeEnv: string,
): AssistantModel | null {
  if (settings.provider === 'off') {
    return null;
  }
  if (settings.provider === 'mock') {
    if (nodeEnv === 'production') {
      throw new Error('The demo assistant cannot run in production. Set ASSISTANT_PROVIDER.');
    }
    return new MockAssistantModel();
  }
  if (!settings.apiKey) {
    throw new Error('ASSISTANT_PROVIDER=anthropic needs ANTHROPIC_API_KEY.');
  }
  return new AnthropicModel({ apiKey: settings.apiKey, model: settings.model });
}
