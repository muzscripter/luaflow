import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Bridge } from './bridge.js';
import { runAgent, type Backend, type Message, type Turn } from './chat.js';
import type { LocalTool } from './mcp-stdio.js';
import { listSessions, loadSession, newSessionId, saveSession } from './sessions.js';
import { NO_TERMINAL, PLAN_ONLY, SKIPPED, UndoStack, type Gate } from './staging.js';
import { changedSource, readWholeSource, stageProposal, type Change } from './studio-tools.js';

const turn = (content: Turn['content']): Turn => ({
  content,
  model: 'claude-haiku-5-5',
  inputTokens: 1,
  outputTokens: 1,
  creditsLeft: null,
});

const scripted = (turns: Turn[]): Backend & { seen: Message[][] } => {
  const seen: Message[][] = [];
  return {
    label: 'test',
    mode: 'credits',
    seen,
    turn: (messages) => {
      seen.push(structuredClone(messages));
      return Promise.resolve(turns.shift() ?? turn([{ type: 'text', text: 'done' }]));
    },
  };
};

const editTool = (applied: string[], needsReview = false): LocalTool => ({
  name: 'edit',
  title: 'edit',
  description: 'edit',
  inputSchema: { type: 'object' },
  readOnly: false,
  needsReview,
  run: () => {
    applied.push('run');
    return Promise.resolve({ status: 'applied' });
  },
  stage: () =>
    Promise.resolve({
      preview: {
        title: 'Edit',
        target: 'Coins',
        source: 'Studio',
        diff: ['- a', '+ b'],
        raw: [],
        note: null,
      },
      apply: () => {
        applied.push('apply');
        return Promise.resolve({ status: 'applied' });
      },
      undo: { label: 'Undo Coins', run: () => Promise.resolve(applied.push('undo')) },
    }),
});

const ask = () => [turn([{ type: 'tool_use', id: 'e1', name: 'edit', input: { path: 'Coins' } }])];
const lastResult = (backend: { seen: Message[][] }) => backend.seen.at(-1)!.at(-1)!.content[0];

describe('reviewed changes in the agent loop', () => {
  it('applies after the person says apply, and leaves an undo step', async () => {
    const applied: string[] = [];
    const undo = new UndoStack();
    const gate = vi.fn<Gate>(() => Promise.resolve('apply'));
    const backend = scripted(ask());
    await runAgent(backend, [editTool(applied)], [], () => undefined, undefined, undefined, {
      gate,
      undo,
    });
    expect(gate).toHaveBeenCalledWith(expect.objectContaining({ target: 'Coins' }), undefined);
    expect(applied).toEqual(['apply']);
    expect(undo.size).toBe(1);
    expect(await undo.undo()).toMatchObject({ label: 'Undo Coins' });
    expect(applied).toEqual(['apply', 'undo']);
  });

  it('changes nothing when skipped, in plan mode, or without a terminal for Studio MCP', async () => {
    for (const [hooks, expected, review] of [
      [{ gate: () => Promise.resolve('skip' as const) }, SKIPPED, false],
      [{ gate: () => Promise.resolve('apply' as const), planOnly: true }, PLAN_ONLY, false],
      [{}, NO_TERMINAL, true],
    ] as const) {
      const applied: string[] = [];
      const backend = scripted(ask());
      await runAgent(
        backend,
        [editTool(applied, review)],
        [],
        () => undefined,
        undefined,
        undefined,
        hooks,
      );
      expect(applied).toEqual([]);
      expect(lastResult(backend)).toMatchObject({ content: JSON.stringify(expected) });
    }
  });

  it('runs plugin changes the old way when nobody is at a terminal (Studio asks there)', async () => {
    const applied: string[] = [];
    await runAgent(scripted(ask()), [editTool(applied)], [], () => undefined);
    expect(applied).toEqual(['run']);
  });

  it('stops without applying when Ctrl+C lands during the question', async () => {
    const applied: string[] = [];
    const controller = new AbortController();
    const gate: Gate = () => {
      controller.abort();
      return Promise.reject(new Error('aborted'));
    };
    await expect(
      runAgent(
        scripted(ask()),
        [editTool(applied)],
        [],
        () => undefined,
        undefined,
        controller.signal,
        { gate },
      ),
    ).rejects.toThrow('Cancelled');
    expect(applied).toEqual([]);
  });
});

describe('plugin proposals in the terminal', () => {
  const source = 'local coins = 0\ncoins += 2\nreturn coins';
  const read = vi.fn((tool: string) =>
    Promise.resolve(
      tool === 'read_source'
        ? {
            source: source
              .split('\n')
              .map((l, i) => `${i + 1}\t${l}`)
              .join('\n'),
            endLine: 3,
            lineCount: 3,
          }
        : { properties: { Anchored: 'false' } },
    ),
  );
  const bridge = {
    state: () => ({ mode: 'manual' }),
    call: vi.fn(() => Promise.resolve({ status: 'applied' })),
  } as unknown as Bridge;

  it('reads whole scripts without line numbers and applies edits like the plugin', async () => {
    expect(await readWholeSource(read, 'S')).toBe(source);
    expect(
      changedSource({ op: 'edit_script', path: 'S', find: '+= 2', replace: '+= 1' }, source),
    ).toContain('coins += 1');
    expect(
      changedSource({ op: 'edit_script', path: 'S', find: 'nope', replace: '' }, source),
    ).toBeNull();
  });

  it('shows one diff for the batch and undoes it with the reverse batch', async () => {
    const changes: Change[] = [
      {
        op: 'edit_script',
        path: 'ServerScriptService.Coins',
        find: 'coins += 2',
        replace: 'coins += 1',
      },
      {
        op: 'create_script',
        parentPath: 'ServerScriptService',
        name: 'Daily',
        className: 'Script',
        source: 'print(1)',
      },
      { op: 'set_property', path: 'Workspace.Part', property: 'Anchored', value: true },
    ];
    const staged = await stageProposal(bridge, 'Fix coins', changes, read);
    expect(staged.preview.diff).toEqual(
      expect.arrayContaining(['- coins += 2', '+ coins += 1', '+ print(1)', '- false', '+ true']),
    );
    expect(staged.preview.note).toContain('manual mode');
    await staged.undo!.run();
    const sent = (bridge.call as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1] as {
      changes: Change[];
    };
    expect(sent.changes).toEqual([
      { op: 'set_property', path: 'Workspace.Part', property: 'Anchored', value: false },
      { op: 'delete_instance', path: 'ServerScriptService.Daily' },
      { op: 'set_source', path: 'ServerScriptService.Coins', source },
    ]);
  });

  it('undoes only a batch Studio applied, and never a rename', async () => {
    const calls = bridge.call as ReturnType<typeof vi.fn>;
    calls.mockResolvedValueOnce({ batchId: 'b1', status: 'waiting_for_approval' });
    const waiting = vi.fn((tool: string) =>
      Promise.resolve(
        tool === 'change_status' ? { status: 'waiting' } : { properties: { Anchored: 'false' } },
      ),
    );
    const staged = await stageProposal(
      bridge,
      'Anchor',
      [{ op: 'set_property', path: 'Workspace.Part', property: 'Anchored', value: true }],
      waiting,
    );
    await staged.apply();
    const sentBefore = calls.mock.calls.length;
    await expect(staged.undo!.run()).rejects.toThrow('still waiting');
    expect(calls.mock.calls.length).toBe(sentBefore);
    const rename = await stageProposal(
      bridge,
      'Rename',
      [{ op: 'set_property', path: 'Workspace.Part', property: 'Name', value: 'Platform' }],
      read,
    );
    expect(rename.undo).toBeNull();
  });

  it('has no terminal undo for deletes', async () => {
    const staged = await stageProposal(
      bridge,
      'Remove',
      [{ op: 'delete_instance', path: 'Workspace.Old' }],
      read,
    );
    expect(staged.undo).toBeNull();
    expect(staged.preview.note).toContain('Ctrl+Z');
  });
});

describe('sessions for /resume', () => {
  it('saves owner-only files and lists the newest first', () => {
    const home = mkdtempSync(join(tmpdir(), 'shiplua-sessions-'));
    try {
      const first = newSessionId(1_700_000_000_000);
      const second = newSessionId(1_700_000_100_000);
      saveSession(home, first, [
        { role: 'user', content: [{ type: 'text', text: 'Fix the coins' }] },
      ]);
      saveSession(home, second, [
        { role: 'user', content: [{ type: 'text', text: 'Daily rewards' }] },
      ]);
      expect(listSessions(home).map((s) => s.title)).toEqual(['Daily rewards', 'Fix the coins']);
      expect(loadSession(home, first)?.messages).toHaveLength(1);
      expect(loadSession(home, '../etc/passwd')).toBeNull();
      if (process.platform !== 'win32') {
        expect(statSync(join(home, 'sessions', `${first}.json`)).mode & 0o777).toBe(0o600);
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe('honest /undo', () => {
  it('says when the last change can only be undone in Studio, then reaches the one before', async () => {
    const undo = new UndoStack();
    const ran: string[] = [];
    undo.push({ label: 'Undo Coins', run: () => Promise.resolve(ran.push('coins')) });
    undo.pushStudioOnly('Playtest run');
    expect(undo.peek()?.studioOnly).toBe(true);
    await expect(undo.undo()).rejects.toThrow('only be undone with Ctrl+Z in Studio');
    expect(ran).toEqual([]);
    expect(await undo.undo()).toMatchObject({ label: 'Undo Coins' });
    expect(ran).toEqual(['coins']);
  });

  it('records a Studio-only marker for applied changes without an undo, and asks with the right hint', async () => {
    const undo = new UndoStack();
    const gate = vi.fn<Gate>(() => Promise.resolve('apply'));
    const tool: LocalTool = {
      ...editTool([]),
      stage: () =>
        Promise.resolve({
          preview: {
            title: 'Playtest',
            target: 'run',
            source: 'Studio',
            diff: [],
            raw: [],
            note: null,
          },
          apply: () => Promise.resolve('started'),
          undo: null,
        }),
    };
    await runAgent(scripted(ask()), [tool], [], () => undefined, undefined, undefined, {
      gate,
      undo,
    });
    expect(gate.mock.calls[0]![0].undoable).toBe(false);
    expect(undo.peek()?.studioOnly).toBe(true);
  });
});
