import type { TeamAgentDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { agentStatus, previewLine } from './agent-status';

const agent: TeamAgentDto = {
  id: '0190f5a0-0000-7000-8000-000000000001',
  name: 'Retention Agent',
  kind: 'SPECIALIST',
  role: 'Finds why players leave',
  isPrimary: false,
  enabled: true,
  reads: [],
  instructions: '',
  projectId: null,
  schedule: 'NONE',
  starterRole: null,
  dailyCreditCap: null,
  madeByAgent: false,
  creditsToday: 0,
  lastRunAt: null,
  nextRunAt: null,
  conversationId: null,
  working: false,
  preview: null,
};

describe('agentStatus', () => {
  it('reads "Stopped by you" for every Agent while Stop all is on', () => {
    const stopped = { at: '2026-10-31T00:00:00.000Z', byYou: true, by: 'you' };
    expect(agentStatus({ ...agent, working: true }, stopped).label).toBe('Stopped by you');
    expect(previewLine(agent, stopped)).toBe('Stopped by you');
  });

  it('shows paused as grey and working as live', () => {
    expect(agentStatus({ ...agent, enabled: false }, null)).toMatchObject({
      label: 'Paused',
      tone: 'idle',
    });
    expect(agentStatus({ ...agent, working: true }, null)).toMatchObject({
      label: 'Working',
      pulse: true,
    });
  });
});

describe('previewLine', () => {
  it('names who wrote the latest line, unless it was the Agent itself', () => {
    const at = '2026-10-31T00:00:00.000Z';
    expect(
      previewLine({ ...agent, preview: { text: 'Found it', from: 'Retention Agent', at } }, null),
    ).toBe('Found it');
    expect(
      previewLine({ ...agent, preview: { text: 'Check the funnel', from: 'Brain', at } }, null),
    ).toBe('Brain: Check the funnel');
    expect(previewLine({ ...agent, preview: { text: 'Why?', from: 'you', at } }, null)).toBe(
      'You: Why?',
    );
    expect(previewLine(agent, null)).toBe('Finds why players leave');
  });
});
