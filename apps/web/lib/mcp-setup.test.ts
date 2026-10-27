import type { AgentTokenDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { CLIENTS, connectionOf, installPrompt, installSteps, removeSteps } from './mcp-setup';

const URL = 'https://app.example/v1/mcp';
const SECRET = 'shiplua_abc123';
const claude = CLIENTS.find((c) => c.id === 'claude')!;

function token(overrides: Partial<AgentTokenDto>): AgentTokenDto {
  return {
    id: '00000000-0000-7000-8000-000000000001',
    label: 'Claude Code on my computer',
    scope: 'READ',
    status: 'ACTIVE',
    createdAt: '2026-10-27T00:00:00.000Z',
    lastUsedAt: null,
    expiresAt: '2027-01-25T00:00:00.000Z',
    revokedAt: null,
    lastRejectedAt: null,
    ...overrides,
  };
}

describe('MCP setup', () => {
  it('never uses bash export on Windows', () => {
    for (const client of CLIENTS) {
      const text = installSteps(client.id, 'windows', URL, SECRET)
        .map((step) => step.code ?? '')
        .join('\n');
      expect(text).not.toContain('export ');
      expect(text).not.toContain('2>/dev/null');
    }
    const codex = installSteps('codex', 'windows', URL, SECRET);
    expect(codex[0]!.code).toBe(`setx SHIPLUA_TOKEN "${SECRET}"`);
    expect(installSteps('codex', 'unix', URL, SECRET)[0]!.code).toBe(
      `export SHIPLUA_TOKEN="${SECRET}"`,
    );
  });

  it('clears an old Claude Code entry before adding, for every project', () => {
    const [step] = installSteps('claude', 'windows', URL, SECRET);
    const lines = step!.code!.split('\n');
    expect(lines[0]).toContain('claude mcp remove shiplua --scope user 2>$null');
    expect(lines[1]).toBe(
      `claude mcp add --transport http --scope user shiplua ${URL} --header "Authorization: Bearer ${SECRET}"`,
    );
    expect(removeSteps('claude', 'unix')[0]!.code).toContain('--scope local 2>/dev/null');
  });

  it('writes a setup message with the right shell and a remove step', () => {
    const prompt = installPrompt('cursor', 'windows', URL, SECRET);
    expect(prompt).toContain('Windows, using PowerShell');
    expect(prompt).toContain('setx SHIPLUA_TOKEN');
    expect(prompt).toContain('Remove any existing "shiplua" server first');
    expect(prompt).toContain('never print it back');
  });

  it('says when a tool is still sending a revoked token', () => {
    expect(connectionOf(claude, []).kind).toBe('none');
    expect(connectionOf(claude, [token({})]).kind).toBe('waiting');
    expect(connectionOf(claude, [token({ lastUsedAt: '2026-10-27T01:00:00.000Z' })])).toMatchObject(
      { kind: 'connected' },
    );
    const revoked = token({
      id: '00000000-0000-7000-8000-000000000002',
      status: 'REVOKED',
      revokedAt: '2026-10-27T01:00:00.000Z',
      lastRejectedAt: '2026-10-27T02:00:00.000Z',
    });
    expect(connectionOf(claude, [revoked]).kind).toBe('stale');
    // A new token used after the last rejected call means the tool moved on.
    expect(
      connectionOf(claude, [token({ lastUsedAt: '2026-10-27T03:00:00.000Z' }), revoked]).kind,
    ).toBe('connected');
    expect(connectionOf(claude, [{ ...revoked, lastRejectedAt: null }]).kind).toBe('disconnected');
    // Other clients' tokens don't count.
    expect(connectionOf(claude, [token({ label: 'Cursor at work' })]).kind).toBe('none');
  });
});
