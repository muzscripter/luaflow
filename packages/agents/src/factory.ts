import type { HostedTier } from '@luaflow/contracts';
import { AnthropicAgentModel } from './anthropic-model.js';
import { MockAgentModel } from './mock-model.js';
import type { AgentModel } from './model-port.js';
import { ModelRoster } from './model-roster.js';

export interface AgentModelSettings {
  provider: 'anthropic' | 'mock' | 'off';
  apiKey: string | null;
  model: string;
  /** Other models members may pick; the default is always included. */
  models?: string[];
  /** Places models in shipLua tiers (AI_MODEL_TIERS); others follow their family. */
  modelTiers?: Record<string, HostedTier>;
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
    return new MockAgentModel(nodeEnv === 'test' ? 0 : undefined);
  }
  if (!settings.apiKey) {
    throw new Error('ASSISTANT_PROVIDER=anthropic needs ANTHROPIC_API_KEY.');
  }
  return new AnthropicAgentModel({ apiKey: settings.apiKey, model: settings.model });
}

/** Every model the configuration allows, built lazily when a conversation first picks one. */
export function createModelRoster(
  settings: AgentModelSettings,
  nodeEnv: string,
  defaultModel: AgentModel | null = createAgentModel(settings, nodeEnv),
): ModelRoster {
  const ids = [...new Set([settings.model, ...(settings.models ?? [])])];
  const apiKey = settings.apiKey;
  return new ModelRoster(
    defaultModel,
    ids,
    (id) => {
      if (!apiKey) throw new Error('No API key for the selected model.');
      return new AnthropicAgentModel({ apiKey, model: id });
    },
    settings.modelTiers ?? {},
  );
}
