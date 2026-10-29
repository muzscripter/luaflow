import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { StdioMcpServer, ToolError, type LocalTool } from './mcp-stdio.js';

const echo: LocalTool = {
  name: 'echo',
  title: 'Echo',
  description: 'Echoes text.',
  inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
  readOnly: true,
  run: (args) => {
    if (typeof args.text !== 'string') return Promise.reject(new ToolError('text is required.'));
    return Promise.resolve({ text: args.text });
  },
};

const server = new StdioMcpServer([echo], {
  name: 'shiplua-studio',
  title: 'shipLua Studio',
  version: '0.1.0',
  instructions: 'Read first.',
});

describe('stdio MCP server', () => {
  it('initializes, lists tools and calls them', async () => {
    const init = await server.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    });
    expect(init).toMatchObject({
      result: { protocolVersion: '2025-03-26', serverInfo: { name: 'shiplua-studio' } },
    });
    const list = await server.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(list).toMatchObject({
      result: { tools: [{ name: 'echo', annotations: { readOnlyHint: true } }] },
    });
    const call = await server.handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'echo', arguments: { text: 'hi' } },
    });
    expect(call).toMatchObject({ result: { structuredContent: { text: 'hi' } } });
  });

  it('reports tool failures as tool errors and ignores notifications', async () => {
    const failed = await server.handle({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'echo', arguments: {} },
    });
    expect(failed).toMatchObject({
      result: { isError: true, content: [{ text: 'text is required.' }] },
    });
    expect(await server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(await server.handle({ jsonrpc: '2.0', id: 5, method: 'resources/list' })).toMatchObject({
      error: { code: -32601 },
    });
  });

  it('speaks newline-delimited JSON over streams', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const done = server.start(input, output);
    const lines: string[] = [];
    output.on('data', (chunk: Buffer) =>
      lines.push(...chunk.toString().split('\n').filter(Boolean)),
    );
    input.write('not json\n');
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })}\n`);
    await new Promise((resolve) => setTimeout(resolve, 20));
    input.end();
    await done;
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'The message is not valid JSON.' },
      },
      { jsonrpc: '2.0', id: 1, result: {} },
    ]);
  });
});
