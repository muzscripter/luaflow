import { AnthropicAgentModel } from './anthropic-model.js';
import { MockAgentModel } from './mock-model.js';
import type { AgentModel } from './model-port.js';

export interface AgentModelSettings {
  provider: 'anthropic' | 'mock' | 'off';
  apiKey: string | null;
  model: string;
}

/** Picks the model from configuration (the assistant's settings). The demo never runs in production. */
export function createAgentModel(settings: AgentModelSettings, nodeEnv: string): AgentModel | null {
  if (settings.provider === 'off') {
    return null;
  }
  if (settings.provider === 'mock') {
    if (nodeEnv === 'production') {
      throw new Error('The demo agent model cannot run in production. Set ASSISTANT_PROVIDER.');
    }
    return new MockAgentModel();
  }
  if (!settings.apiKey) {
    throw new Error('ASSISTANT_PROVIDER=anthropic needs ANTHROPIC_API_KEY.');
  }
  return new AnthropicAgentModel({ apiKey: settings.apiKey, model: settings.model });
}
