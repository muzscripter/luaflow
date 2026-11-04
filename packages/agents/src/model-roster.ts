import type { HostedTier } from '@luaflow/contracts';
import { contextWindowFor } from './context-window.js';
import type { AgentModel } from './model-port.js';

/** What the model picker shows for one model. Only models the server is configured with appear. */
export interface ModelOption {
  id: string;
  provider: 'anthropic' | 'mock';
  label: string;
  /** Documented input context window in tokens, or null when shipLua does not know it. */
  contextWindow: number | null;
  /** Short, factual notes for the picker, e.g. "Deepest planning", "Fastest". */
  strengths: string[];
  tier: 'deep' | 'balanced' | 'fast' | 'demo';
  /** shipLua's tier for plans and screens (Lite, Plus, Max); see HOSTED_TIER_NAMES. */
  hostedTier: HostedTier;
  isDefault: boolean;
  /** Adaptive thinking + effort on the Messages API (Opus/Sonnet/Fable 5+). */
  supportsThinking: boolean;
}

/** Models known to accept `thinking: {type:'adaptive'}` and `output_config.effort`. */
export function modelSupportsThinking(id: string, provider: 'anthropic' | 'mock'): boolean {
  if (provider !== 'anthropic') return false;
  return /^(claude-opus-|claude-sonnet-|claude-fable-)/.test(id);
}

interface Known {
  label: string;
  tier: ModelOption['tier'];
  strengths: string[];
}

/** Claude models shipLua knows how to describe; anything else is listed by its id. */
const KNOWN: { pattern: RegExp; info: Known }[] = [
  {
    pattern: /^claude-opus-/,
    info: {
      label: 'Claude Opus',
      tier: 'deep',
      strengths: ['Best for plans and investigations', 'Slowest and most expensive'],
    },
  },
  {
    pattern: /^claude-fable-/,
    info: {
      label: 'Claude Fable',
      tier: 'deep',
      strengths: ['Best for plans and investigations', 'Slowest and most expensive'],
    },
  },
  {
    pattern: /^claude-sonnet-/,
    info: {
      label: 'Claude Sonnet',
      tier: 'balanced',
      strengths: ['Good everyday answers', 'Faster and cheaper than Opus'],
    },
  },
  {
    pattern: /^claude-haiku-/,
    info: {
      label: 'Claude Haiku',
      tier: 'fast',
      strengths: ['Quick lookups and summaries', 'Cheapest'],
    },
  },
];

function versionOf(id: string): string | null {
  const match = /-(\d+)-(\d+)(?:$|-)/.exec(id) ?? /-(\d+)(?:$|-)/.exec(id);
  if (!match) return null;
  return match[2] ? `${match[1]}.${match[2]}` : (match[1] ?? null);
}

const HOSTED_TIER_OF: Record<ModelOption['tier'], HostedTier> = {
  fast: 'lite',
  demo: 'lite',
  balanced: 'plus',
  deep: 'max',
};

export function describeModel(
  id: string,
  provider: 'anthropic' | 'mock',
  isDefault: boolean,
  /** Server configuration (AI_MODEL_TIERS) placing a model in a tier, e.g. a new provider's. */
  tierOverride?: HostedTier,
): ModelOption {
  if (provider === 'mock') {
    return {
      id,
      provider,
      label: 'Demo model',
      contextWindow: null,
      strengths: ['No AI provider is connected', 'Answers are labelled demo output'],
      tier: 'demo',
      hostedTier: tierOverride ?? 'lite',
      isDefault,
      supportsThinking: false,
    };
  }
  const known = KNOWN.find((entry) => entry.pattern.test(id))?.info;
  const version = versionOf(id);
  return {
    id,
    provider,
    label: known ? `${known.label}${version ? ` ${version}` : ''}` : id,
    contextWindow: contextWindowFor(id),
    strengths: [...(known?.strengths ?? []), 'Reads your studio through tools'],
    tier: known?.tier ?? 'balanced',
    hostedTier: tierOverride ?? HOSTED_TIER_OF[known?.tier ?? 'balanced'],
    isDefault,
    supportsThinking: modelSupportsThinking(id, provider),
  };
}

/**
 * The models this server may run. A conversation names one by id; anything not on the list is
 * refused, so a member can never reach a model the operator did not configure.
 */
export class ModelRoster {
  private readonly cache = new Map<string, AgentModel>();

  constructor(
    private readonly defaultModel: AgentModel | null,
    private readonly ids: string[],
    private readonly build: (id: string) => AgentModel,
    private readonly tierOverrides: Readonly<Record<string, HostedTier>> = {},
  ) {
    if (defaultModel) this.cache.set(defaultModel.model, defaultModel);
  }

  get available(): boolean {
    return this.defaultModel !== null;
  }

  get defaultId(): string | null {
    return this.defaultModel?.model ?? null;
  }

  options(): ModelOption[] {
    if (!this.defaultModel) return [];
    if (this.defaultModel.isMock) {
      return [describeModel(this.defaultModel.model, 'mock', true)];
    }
    return this.ids.map((id) =>
      describeModel(id, 'anthropic', id === this.defaultModel?.model, this.tierOverrides[id]),
    );
  }

  allows(id: string): boolean {
    return this.options().some((option) => option.id === id);
  }

  /** The model for a run: the conversation's pick when it is still allowed, else the default. */
  modelFor(id: string | null | undefined): AgentModel | null {
    if (!this.defaultModel) return null;
    if (!id || this.defaultModel.isMock || !this.allows(id)) return this.defaultModel;
    let model = this.cache.get(id);
    if (!model) {
      model = this.build(id);
      this.cache.set(id, model);
    }
    return model;
  }
}
