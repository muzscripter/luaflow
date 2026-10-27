import { describe, expect, it } from 'vitest';
import { buildConversationPrompt } from './prompt.js';

const base = {
  orgName: 'Studio',
  role: 'owner',
  context: [{ label: 'experience', name: 'Garden Rush', id: 'p1' }],
  notes: null,
  history: [],
  compacted: 0,
  message: 'What should we try next?',
  needsTitle: false,
  reads: ['get_game_metrics'],
  proposes: [],
  caps: { maxToolCalls: 12, maxProposals: 4 },
};

describe('buildConversationPrompt', () => {
  it('puts the game memory in the message as data, marking unconfirmed lines', () => {
    const { system, user } = buildConversationPrompt({
      ...base,
      memory: [
        { kind: 'TRIED', text: 'A 99 Robux starter pack sold poorly', kept: true },
        { kind: 'AVOID', text: 'No paid loot boxes', kept: false },
      ],
    });
    expect(user).toMatch(/- Tried: A 99 Robux starter pack sold poorly\n/);
    expect(user).toMatch(/- Avoid: No paid loot boxes \(unconfirmed\)/);
    expect(system).not.toMatch(/starter pack/);
    expect(system).toMatch(/do not suggest again what the team tried/);
  });

  it('leaves the memory out when there is none', () => {
    expect(buildConversationPrompt(base).user).not.toMatch(/keeps about this game/);
  });
});
