import { describe, expect, it } from 'vitest';
import { friendlyAnswerText } from './friendly-answer';

describe('friendlyAnswerText', () => {
  const sources = [
    {
      ref: 'playbook:pity-systems',
      kind: 'playbook' as const,
      label: 'Hard pity',
      target: { type: 'playbook', topic: 'rng', id: 'pity-systems' },
    },
  ];

  it('keeps playbook refs in Professional and Scientist', () => {
    const text = 'Try playbook:pity-systems next.';
    expect(friendlyAnswerText(text, sources, 'PROFESSIONAL')).toBe(text);
    expect(friendlyAnswerText(text, sources, 'SCIENTIST')).toBe(text);
  });

  it('replaces playbook refs with titles in Understanding and Learning', () => {
    const text = 'Try playbook:pity-systems next.';
    expect(friendlyAnswerText(text, sources, 'UNDERSTANDING')).toBe('Try Hard pity next.');
    expect(friendlyAnswerText(text, sources, 'LEARNING')).toBe('Try Hard pity next.');
  });

  it('falls back to a plain phrase when the ref was not cited', () => {
    expect(friendlyAnswerText('See playbook:unknown-idea', [], 'UNDERSTANDING')).toBe(
      'See playbook idea',
    );
  });
});
