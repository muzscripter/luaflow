import { describe, expect, it } from 'vitest';
import { citeStructured, resolveCitations } from './citations.js';
import { MockAgentModel } from './mock-model.js';
import type { AgentModel } from './model-port.js';
import { describeModel, ModelRoster } from './model-roster.js';
import type { CitedSource } from './runner.js';

describe('citations', () => {
  const briefing = {
    releases: [
      { id: 'r1', name: 'Halloween', readiness: { percent: 40 }, targetDate: '2026-10-31' },
    ],
    tasks: [{ number: 7, title: 'Fix lag', status: 'TODO' }],
    events: [{ id: 'e1', name: 'Weekend', startsAt: 'a', endsAt: 'b' }],
    metric: {
      ref: 'metric:p1:CrashRate',
      label: 'Crash rate',
      target: { type: 'metric', projectId: 'p1' },
    },
    noise: { name: 'not a record' },
  };

  it('recognises records by their shape', () => {
    expect(
      citeStructured(briefing)
        .map((source) => source.ref)
        .sort(),
    ).toEqual(['event:e1', 'metric:p1:CrashRate', 'release:r1', 'task:7']);
  });

  it('recognises playbook ideas and points them at the resource center', () => {
    const [source] = citeStructured({
      ideas: [{ ref: 'playbook:pity-systems', title: 'Hard pity', topic: 'rng' }],
    });
    expect(source).toEqual({
      ref: 'playbook:pity-systems',
      kind: 'playbook',
      label: 'Hard pity',
      target: { type: 'playbook', topic: 'rng', id: 'pity-systems' },
    });
  });

  it('keeps marker positions and drops refs the run never read', () => {
    const seen = new Map<string, CitedSource>(
      citeStructured(briefing).map((source) => [source.ref, source]),
    );
    const resolved = resolveCitations(['release:r1', '#7', 'task:99', 'task:#7'], seen);
    expect(resolved.map((source) => source?.ref ?? null)).toEqual([
      'release:r1',
      'task:7',
      null,
      'task:7',
    ]);
    expect(resolveCitations(undefined, seen)).toEqual([]);
  });
});

describe('model roster', () => {
  const fake = (id: string) =>
    ({ model: id, isMock: false, provider: 'anthropic' }) as unknown as AgentModel;

  it('offers only configured models and falls back to the default', () => {
    const roster = new ModelRoster(
      fake('claude-sonnet-5-5'),
      ['claude-sonnet-5-5', 'claude-haiku-5-5'],
      fake,
    );
    expect(roster.options().map((option) => [option.id, option.isDefault])).toEqual([
      ['claude-sonnet-5-5', true],
      ['claude-haiku-5-5', false],
    ]);
    expect(roster.allows('claude-opus-5-5')).toBe(false);
    expect(roster.modelFor('claude-opus-5-5')?.model).toBe('claude-sonnet-5-5');
    expect(roster.modelFor('claude-haiku-5-5')?.model).toBe('claude-haiku-5-5');
    expect(roster.modelFor('claude-haiku-5-5')).toBe(roster.modelFor('claude-haiku-5-5'));
  });

  it('shows only the demo model when no provider is connected', () => {
    const roster = new ModelRoster(new MockAgentModel(0), ['claude-sonnet-5-5'], fake);
    expect(roster.options().map((option) => option.id)).toEqual(['demo']);
    expect(roster.modelFor('claude-sonnet-5-5')?.isMock).toBe(true);
    expect(new ModelRoster(null, [], fake).options()).toEqual([]);
  });

  it('labels Claude models by family and version', () => {
    expect(describeModel('claude-haiku-5-5', 'anthropic', false)).toMatchObject({
      label: 'Claude Haiku 5.5',
      tier: 'fast',
      supportsThinking: false,
    });
    expect(describeModel('claude-opus-5-5', 'anthropic', true)).toMatchObject({
      supportsThinking: true,
    });
    expect(describeModel('custom-model', 'anthropic', false).label).toBe('custom-model');
  });
});
