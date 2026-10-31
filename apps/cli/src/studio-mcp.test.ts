import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  editPairs,
  invertEdit,
  StdioMcpClient,
  studioMcpCommand,
  studioMcpTools,
} from './studio-mcp.js';

/** A pretend Studio MCP: answers initialize, tools/list and tools/call over stdio. */
function fakeStudio(tools: { name: string }[], calls: { name: string; args: unknown }[]) {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const child = Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr: new PassThrough(),
    kill: () => true,
  }) as unknown as ChildProcessWithoutNullStreams;
  let buffer = '';
  stdin.on('data', (chunk: Buffer) => {
    buffer += chunk.toString();
    let at: number;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const message = JSON.parse(buffer.slice(0, at)) as {
        id?: number;
        method: string;
        params?: { name: string; arguments: unknown };
      };
      buffer = buffer.slice(at + 1);
      if (message.id === undefined) continue;
      let result: unknown = {};
      if (message.method === 'tools/list') result = { tools };
      if (message.method === 'tools/call') {
        calls.push({ name: message.params!.name, args: message.params!.arguments });
        result = { content: [{ type: 'text', text: `ran ${message.params!.name}` }] };
      }
      stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n`);
    }
  });
  return child;
}

describe('studioMcpCommand', () => {
  it('finds mcp.bat on Windows and StudioMCP on macOS, and can be turned off', () => {
    const yes = () => true;
    expect(
      studioMcpCommand({ LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' }, 'win32', yes),
    ).toEqual({
      command: 'cmd.exe',
      args: ['/c', expect.stringContaining('mcp.bat')],
    });
    expect(studioMcpCommand({}, 'darwin', yes)?.command).toBe(
      '/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP',
    );
    expect(studioMcpCommand({}, 'darwin', () => false)).toBeNull();
    expect(studioMcpCommand({}, 'linux', yes)).toBeNull();
    expect(studioMcpCommand({ SHIPLUA_STUDIO_MCP: 'off' }, 'darwin', yes)).toBeNull();
  });
});

describe('Studio MCP tools', () => {
  it('passes reads through, puts edits behind review, and never offers code or input tools', async () => {
    const calls: { name: string; args: unknown }[] = [];
    const client = new StdioMcpClient('studio', [], () =>
      fakeStudio(
        [
          { name: 'script_read' },
          { name: 'multi_edit' },
          { name: 'execute_luau' },
          { name: 'user_mouse_input' },
          { name: 'insert_asset' },
        ],
        calls,
      ),
    );
    await client.start(2_000);
    const tools = studioMcpTools(client, await client.listTools());
    expect(tools.map((t) => [t.name, t.readOnly, t.needsReview === true])).toEqual([
      ['roblox_script_read', true, false],
      ['roblox_multi_edit', false, true],
    ]);
    expect(await tools[0]!.run({ studio_id: 's1', path: 'game.A' })).toBe('ran script_read');

    const edit = {
      studio_id: 's1',
      file_path: 'game.ServerScriptService.Coins',
      edits: [
        { old_string: 'coins += 2', new_string: 'coins += 1' },
        { old_string: 'print("x")', new_string: 'print("y")' },
      ],
    };
    const staged = await tools[1]!.stage!(edit);
    expect(staged.preview.target).toBe('game.ServerScriptService.Coins');
    expect(staged.preview.diff).toContain('- coins += 2');
    expect(staged.preview.diff).toContain('+ coins += 1');
    expect(calls).toHaveLength(1);
    await staged.apply();
    await staged.undo!.run();
    expect(calls.map((c) => c.name)).toEqual(['script_read', 'multi_edit', 'multi_edit']);
    expect((calls[2]!.args as typeof edit).edits).toEqual([
      { old_string: 'print("y")', new_string: 'print("x")' },
      { old_string: 'coins += 1', new_string: 'coins += 2' },
    ]);
    client.close();
  });

  it('treats a "no match" text answer as a failed edit', async () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const child = Object.assign(new EventEmitter(), {
      stdin,
      stdout,
      stderr: new PassThrough(),
      kill: () => true,
    }) as unknown as ChildProcessWithoutNullStreams;
    stdin.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n').filter(Boolean)) {
        const m = JSON.parse(line) as { id?: number; method: string };
        if (m.id === undefined) continue;
        const result =
          m.method === 'tools/list'
            ? { tools: [{ name: 'multi_edit' }] }
            : m.method === 'tools/call'
              ? { content: [{ type: 'text', text: 'Edit 1: no match for old_string' }] }
              : {};
        stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n`);
      }
    });
    const client = new StdioMcpClient('studio', [], () => child);
    await client.start(2_000);
    const [tool] = studioMcpTools(client, await client.listTools());
    const staged = await tool!.stage!({
      path: 'game.A',
      edits: [{ old_string: 'a', new_string: 'b' }],
    });
    await expect(staged.apply()).rejects.toThrow('did not make the edit');
    await expect(staged.undo!.run()).rejects.toThrow('did not make the edit');
    client.close();
  });

  it('reads edit pairs only when it recognises them, and never inverts a new script', () => {
    expect(editPairs({ edits: [{ find: 'a', replace: 'b' }] })?.pairs).toEqual([
      { old: 'a', new: 'b' },
    ]);
    expect(editPairs({ edits: [{ text: 'a' }] })).toBeNull();
    expect(invertEdit({ edits: [{ old_string: '', new_string: 'local x = 1' }] })).toBeNull();
    expect(invertEdit({ edits: [{ old_string: 'print(1)', new_string: '' }] })).toBeNull();
  });
});
