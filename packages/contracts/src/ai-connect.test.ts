import { describe, expect, it } from 'vitest';
import { AI_PATHS, INSTALL_TROUBLESHOOTING, localMcpSnippets } from './ai-connect.js';

describe('Connect your AI', () => {
  it('offers two paths, each saying what it costs', () => {
    expect(AI_PATHS.map((path) => path.id)).toEqual(['own_tool', 'shiplua_chat']);
    for (const path of AI_PATHS) expect(path.cost.length).toBeGreaterThan(10);
  });

  it('starts shiplua-mcp through cmd /c on Windows, directly elsewhere', () => {
    const windows = localMcpSnippets('windows');
    expect(windows[0]?.code).toBe('claude mcp add shiplua-studio -- cmd /c shiplua-mcp');
    expect(JSON.parse(windows[2]?.code ?? '{}')).toEqual({
      mcpServers: { 'shiplua-studio': { command: 'cmd', args: ['/c', 'shiplua-mcp'] } },
    });
    expect(localMcpSnippets('unix')[1]?.code).toBe('codex mcp add shiplua-studio -- shiplua-mcp');
  });

  it('never tells anyone to disable Windows Security or install from npm', () => {
    const text = INSTALL_TROUBLESHOOTING.flatMap((item) => item.steps).join(' ');
    expect(text).not.toMatch(/(disable|turn off|pause) (windows security|defender|antivirus)/i);
    expect(text).toContain('There is no npm package');
  });
});
