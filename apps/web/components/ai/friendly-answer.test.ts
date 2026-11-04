import { describe, expect, it } from 'vitest';
import { friendlyAnswerText } from './friendly-answer';

describe('friendlyAnswerText', () => {
  it('replaces playbook refs with citation titles', () => {
    const text = 'Try playbook:pity-systems next.';
    const out = friendlyAnswerText(text, [
      {
        ref: 'playbook:pity-systems',
        kind: 'playbook',
        label: 'Hard pity',
        target: { type: 'playbook', topic: 'rng', id: 'pity-systems' },
      },
    ]);
    expect(out).toBe('Try Hard pity next.');
  });

  it('keeps ids as written in Scientist and hides them in the other styles', () => {
    const text = 'Try playbook:pity-systems next.';
    expect(friendlyAnswerText(text, [], 'SCIENTIST')).toBe(text);
    expect(friendlyAnswerText(text, [], 'UNDERSTANDING')).not.toMatch(/playbook:/);
    expect(friendlyAnswerText(text, [], 'PROFESSIONAL')).not.toMatch(/playbook:/);
  });

  it('replaces checklist item ids with questions', () => {
    const out = friendlyAnswerText('You still need instant-spawn.', null);
    expect(out).toContain('spawn straight into the world');
    expect(out).not.toContain('instant-spawn');
  });

  it('leaves ordinary words that are also one-word ids alone', () => {
    const text = 'This is a multiplayer game with a collection of pets.';
    expect(friendlyAnswerText(text, null)).toBe(text);
    expect(friendlyAnswerText('Answer `multiplayer` first.', null)).not.toContain('`multiplayer`');
  });
});
