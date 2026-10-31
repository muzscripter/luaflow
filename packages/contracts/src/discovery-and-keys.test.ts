import { describe, expect, it } from 'vitest';
import { apiKeyPasteProblem } from './connections.js';
import { discoveryText, discoveryUrl } from './projects.js';

describe('discoveryText', () => {
  const at = '2026-10-29T00:00:00.000Z';
  it('names where a game was found', () => {
    expect(discoveryText({ via: 'studio', label: 'Studio', at })).toBe('Found in Roblox Studio');
    expect(discoveryText({ via: 'mcp', label: 'Codex', at })).toBe('Found via Codex');
    expect(discoveryText({ via: 'mcp', label: null, at })).toBe('Found via your AI tool');
    expect(discoveryText({ via: 'connection', label: '@builder', at })).toBe(
      'Found from your Roblox connection',
    );
  });

  it('links to the Creator Hub page only for a numeric universe', () => {
    expect(discoveryUrl('123')).toBe(
      'https://create.roblox.com/dashboard/creations/experiences/123/overview',
    );
    expect(discoveryUrl(null)).toBeNull();
    expect(discoveryUrl('12a')).toBeNull();
  });
});

describe('apiKeyPasteProblem', () => {
  it('accepts something shaped like an Open Cloud key', () => {
    expect(apiKeyPasteProblem(`  ${'a'.repeat(60)}  `)).toBeNull();
  });

  it('explains what is wrong with the paste', () => {
    expect(apiKeyPasteProblem('')).toMatch(/Paste the key/);
    expect(apiKeyPasteProblem('short')).toMatch(/too short/);
    expect(apiKeyPasteProblem(`${'a'.repeat(30)} ${'b'.repeat(30)}`)).toMatch(/spaces/);
    expect(apiKeyPasteProblem('x'.repeat(5000))).toMatch(/too long/);
  });

  it('refuses a Roblox cookie', () => {
    expect(apiKeyPasteProblem(`_|WARNING:-DO-NOT-SHARE-THIS.${'x'.repeat(40)}`)).toMatch(/cookie/);
  });
});
