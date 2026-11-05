import { describe, expect, it } from 'vitest';
import { buildConversationPrompt, buildPrompt } from './prompt.js';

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
    const { shared, system, user } = buildConversationPrompt({
      ...base,
      memory: [
        { kind: 'TRIED', text: 'A 99 Robux starter pack sold poorly', kept: true },
        { kind: 'AVOID', text: 'No paid loot boxes', kept: false },
      ],
    });
    expect(user).toMatch(/- Tried: A 99 Robux starter pack sold poorly\n/);
    expect(user).toMatch(/- Avoid: No paid loot boxes \(unconfirmed\)/);
    expect(`${shared}${system}`).not.toMatch(/starter pack/);
    expect(shared).toMatch(/do not suggest again what the team tried/);
  });

  it('leaves the memory out when there is none', () => {
    expect(buildConversationPrompt(base).user).not.toMatch(/keeps about this game/);
  });

  it('keeps helping when a tool or data is missing, with real setup links', () => {
    const { shared } = buildConversationPrompt(base);
    expect(shared).toMatch(/never stop at "I can’t"/);
    expect(shared).toMatch(/get_setup_help/);
    expect(shared).toMatch(/Studio MCP/);
    expect(shared).toMatch(/suggest_playbook_answers/);
  });

  it('tells the model to use checklist questions and titles, not raw ids', () => {
    const { shared } = buildConversationPrompt(base);
    expect(shared).toMatch(/never raw playbook:<id>/);
    expect(shared).toMatch(/checklist question text/);
  });

  it('keeps the cached rules free of anything about this studio or answer', () => {
    const a = buildConversationPrompt(base);
    const b = buildConversationPrompt({
      ...base,
      orgName: 'Other',
      role: 'viewer',
      context: [],
      reads: [],
      proposes: ['draft_task'],
      needsTitle: true,
      memory: [{ kind: 'FACT', text: 'Peak is Saturday', kept: true }],
    });
    expect(a.shared).toBe(b.shared);
    expect(a.shared).not.toMatch(/"Studio"|Garden Rush|role is/);
    expect(a.system).toMatch(/"Studio"/);
    expect(a.system).toMatch(/Garden Rush/);
  });

  it('asks for markdown answers first and keeps Guardian out of shared rules', () => {
    const { shared, user } = buildConversationPrompt({
      ...base,
      attachments: [{ id: 'd1', title: 'Economy notes', kind: 'NOTES' }],
      reads: ['get_doc', 'get_period_summary', 'show_chart'],
    });
    expect(shared).toMatch(/Lead with the answer/);
    expect(shared).toMatch(/GitHub-flavoured markdown/);
    expect(shared).toMatch(/get_period_summary/);
    expect(shared).toMatch(/code review findings/);
    expect(shared).toMatch(/Do not use internal product names such as "Guardian"/);
    expect(shared).not.toMatch(/Guardian findings/);
    expect(user).toMatch(/Economy notes/);
    expect(user).toMatch(/get_doc/);
  });
});

describe('answer style', () => {
  it('words the answer per style without touching the shared rules', () => {
    const understanding = buildConversationPrompt({ ...base, answerStyle: 'UNDERSTANDING' });
    const scientist = buildConversationPrompt({ ...base, answerStyle: 'SCIENTIST' });
    const none = buildConversationPrompt(base);
    expect(understanding.shared).toBe(scientist.shared);
    expect(understanding.system).toMatch(/Answer style Understanding/);
    expect(understanding.system).toMatch(/never raw playbook:<id>/);
    expect(scientist.system).toMatch(/Answer style Scientist/);
    expect(none.system).toMatch(/Answer style Professional/);
  });
});

describe('buildPrompt', () => {
  it('gives agent runs the same fallback rule', () => {
    const { shared, system } = buildPrompt({
      orgName: 'Studio',
      projectName: 'Garden Rush',
      template: 'CUSTOM',
      instructions: '',
      canPropose: false,
      trigger: 'MANUAL',
      question: null,
      reads: ['get_setup_help'],
      caps: { maxToolCalls: 12, maxProposals: 4 },
    });
    expect(shared).toMatch(/never invent a URL/);
    expect(shared).not.toMatch(/Garden Rush/);
    expect(shared).not.toMatch(/Guardian findings/);
    expect(system).toMatch(/Garden Rush/);
  });
});
