import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { editText } from './editor.js';
import {
  loadScriptIndex,
  matchMentions,
  mentionAt,
  mentionComplete,
  mentionLines,
  mentionNote,
  mentionsIn,
  pathsIn,
  scriptsInTree,
} from './mentions.js';
import type { LocalTool } from './mcp-stdio.js';
import { logText, playtestPrompt, playtestSeconds, resolveSlash } from './slash.js';
import {
  checkpointLabel,
  NothingToUndo,
  partsNote,
  UndoStack,
  type Gate,
  type Staged,
} from './staging.js';
import { chosenEdit } from './studio-mcp.js';
import {
  approvalHint,
  approvalQuestion,
  makePaint,
  partQuestion,
  readDecision,
  readPart,
} from './tui.js';
import { runAgent, type Backend, type Turn } from './chat.js';

const plain = makePaint(false);

const tree = {
  path: 'game',
  children: [
    {
      name: 'ServerScriptService',
      className: 'ServerScriptService',
      childCount: 2,
      children: [
        { name: 'Coins', className: 'Script', childCount: 0 },
        {
          name: 'Shop',
          className: 'Folder',
          childCount: 1,
          children: [{ name: 'Prices', className: 'ModuleScript', childCount: 0 }],
        },
      ],
    },
    { name: 'Workspace', className: 'Workspace', childCount: 0 },
  ],
};

describe('@ mentions', () => {
  it('collects script paths from list_instances, from the root and from a service', () => {
    expect(scriptsInTree(tree)).toEqual([
      'ServerScriptService.Coins',
      'ServerScriptService.Shop.Prices',
    ]);
    expect(
      scriptsInTree({
        path: 'StarterPlayer',
        name: 'StarterPlayer',
        className: 'StarterPlayer',
        children: [{ name: 'Input', className: 'LocalScript' }],
      }),
    ).toEqual(['StarterPlayer.Input']);
  });

  it('finds paths in Studio MCP text', () => {
    expect([...pathsIn('Found game.ServerScriptService.Coins:12 and Workspace.Map.Door')]).toEqual([
      'ServerScriptService.Coins',
      'Workspace.Map.Door',
    ]);
  });

  it('reads the index once through the plugin, ignoring services that fail', async () => {
    const calls: unknown[] = [];
    const tools = [
      {
        name: 'list_instances',
        run: (args: Record<string, unknown>) => {
          calls.push(args);
          if (!args.path) return Promise.resolve(tree);
          if (args.path === 'StarterPlayer')
            return Promise.resolve({
              path: 'StarterPlayer',
              children: [{ name: 'Input', className: 'LocalScript' }],
            });
          return Promise.reject(new Error('nothing there'));
        },
      },
    ] as unknown as LocalTool[];
    expect(await loadScriptIndex(tools)).toEqual([
      'ServerScriptService.Coins',
      'ServerScriptService.Shop.Prices',
      'StarterPlayer.Input',
    ]);
    expect(await loadScriptIndex([])).toEqual([]);
  });

  it('knows the @word being typed and narrows the list, last name part first', () => {
    expect(mentionAt('fix @Co')).toBe('Co');
    expect(mentionAt('@')).toBe('');
    expect(mentionAt('mail me@x.com ')).toBeNull();
    const paths = ['ReplicatedStorage.CoinUI', 'ServerScriptService.Coins', 'Workspace.Shop'];
    expect(matchMentions(paths, 'coin')).toEqual([
      'ReplicatedStorage.CoinUI',
      'ServerScriptService.Coins',
    ]);
    expect(matchMentions(paths, 'service')).toEqual(['ServerScriptService.Coins']);
    expect(mentionComplete('fix @Coins', paths)).toEqual([
      ['@ServerScriptService.Coins '],
      '@Coins',
    ]);
    expect(mentionComplete('no mention', paths)).toBeNull();
  });

  it('shows reading, empty and match states under the prompt', () => {
    expect(mentionLines(null, '', plain, '  ')[0]).toContain('Reading the scripts');
    expect(mentionLines([], '', plain, '  ')[0]).toContain('connect Studio');
    expect(mentionLines(['A.B'], 'zz', plain, '  ')[0]).toContain('No script matches');
    expect(mentionLines(['A.B'], 'b', plain, '  ')[0]).toContain('A.B');
  });

  it('tells the model which scripts were named', () => {
    expect(mentionsIn('why does @ServerScriptService.Coins break with @Workspace.Door?')).toEqual([
      'ServerScriptService.Coins',
      'Workspace.Door',
    ]);
    expect(mentionsIn('email me@site or @alone')).toEqual([]);
    expect(mentionNote(['A.B'])).toContain('Read it first');
  });
});

describe('per-edit review', () => {
  const args = {
    file: 'ServerScriptService.Coins',
    edits: [
      { old_string: 'a = 1', new_string: 'a = 2' },
      { old_string: 'b = 1', new_string: 'b = 2' },
      { old_string: 'c = 1', new_string: 'c = 2' },
    ],
  };

  it('keeps only the chosen edits, with the person’s own text', () => {
    expect(
      chosenEdit(args, [{ keep: true }, { keep: false }, { keep: true, text: 'c = 3' }]),
    ).toEqual({
      file: 'ServerScriptService.Coins',
      edits: [
        { old_string: 'a = 1', new_string: 'a = 2' },
        { old_string: 'c = 1', new_string: 'c = 3' },
      ],
    });
    expect(chosenEdit(args, [{ keep: false }, { keep: false }, { keep: false }])).toBeNull();
  });

  it('reads the answers', () => {
    expect(readDecision('a', 3)).toBe('apply');
    expect(readDecision('r', 3)).toBe('review');
    expect(readDecision('r', 1)).toBe('skip');
    expect(readDecision('e', 1)).toBe('edit');
    expect(readDecision('e', 0)).toBe('skip');
    expect(readDecision('')).toBe('skip');
    expect(readPart('a')).toBe('keep');
    expect(readPart('A')).toBe('keep-rest');
    expect(readPart('S')).toBe('drop-rest');
    expect(readPart('e')).toBe('edit');
    expect(readPart('')).toBe('drop');
    expect(approvalHint(plain, true, 3)).toContain('[r] one edit at a time (3)');
    expect(approvalHint(plain, true, 0)).not.toContain('[e]');
    expect(approvalQuestion('Studio', plain)).toContain('Apply to Studio?');
    expect(partQuestion(1, 3, plain)).toContain('edit 2 of 3');
  });

  it('tells the model when only some edits landed', () => {
    expect(partsNote([{ keep: true }, { keep: true }])).toBeNull();
    expect(partsNote([{ keep: true }, { keep: false }])).toContain('applied 1 of 2 edits');
    expect(partsNote([{ keep: true, text: 'x' }])).toContain('changed the new text of 1');
  });

  it('applies the restaged change and passes the note on', async () => {
    const applied: string[] = [];
    const staged = (label: string): Staged => ({
      preview: { title: 'Edit', target: 'X', source: 'Studio', diff: [], raw: [], note: null },
      apply: () => {
        applied.push(label);
        return Promise.resolve('ok');
      },
      undo: null,
      restage: (choices) => (choices.some((c) => c.keep) ? staged('partial') : null),
    });
    const tool = {
      name: 'edit',
      title: 'Edit',
      description: 'Edits a script',
      readOnly: false,
      needsReview: true,
      inputSchema: { type: 'object' },
      run: () => Promise.resolve('ran'),
      stage: () => Promise.resolve(staged('full')),
    } as unknown as LocalTool;
    const turns: Turn[] = [
      {
        content: [{ type: 'tool_use', id: 't1', name: 'edit', input: {} }],
        model: 'm',
        inputTokens: 1,
        outputTokens: 1,
        creditsLeft: null,
      },
      {
        content: [{ type: 'text', text: 'done' }],
        model: 'm',
        inputTokens: 1,
        outputTokens: 1,
        creditsLeft: null,
      },
    ];
    const backend: Backend = {
      label: 'test',
      mode: 'own',
      turn: () => Promise.resolve(turns.shift() as Turn),
    };
    const gate: Gate = () => Promise.resolve({ parts: [{ keep: true }, { keep: false }] });
    const messages = [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'go' }] }];
    await runAgent(backend, [tool], messages, () => undefined, undefined, undefined, { gate });
    expect(applied).toEqual(['partial']);
    expect(JSON.stringify(messages)).toContain('applied 1 of 2 edits');
  });

  it('opens the editor on a temporary file and returns what was saved', () => {
    const run = ((_command: string, args: string[]) => {
      const file = args.at(-1) ?? '';
      writeFileSync(file, 'a = 5\n');
      return { status: 0 };
    }) as never;
    expect(editText('a = 2', 'Coins.luau', run)).toBe('a = 5');
    expect(editText('a', 'x', (() => ({ status: 1 })) as never)).toBeNull();
  });
});

describe('/rewind', () => {
  it('undoes back to a checkpoint, noting Studio-only steps', async () => {
    const stack = new UndoStack();
    const ran: string[] = [];
    stack.push({ label: 'one', run: () => Promise.resolve(ran.push('one')) });
    stack.push({ label: 'two', run: () => Promise.resolve(ran.push('two')) });
    stack.pushStudioOnly('Playtest');
    const done = await stack.rewindTo(1);
    expect(done.undone).toEqual(['two']);
    expect(done.studioOnly[0]).toContain('Ctrl+Z');
    expect(done.failed).toBeNull();
    expect(stack.size).toBe(1);
  });

  it('stops at a step that fails and keeps it', async () => {
    const stack = new UndoStack();
    stack.push({ label: 'one', run: () => Promise.resolve(1) });
    stack.push({ label: 'bad', run: () => Promise.reject(new Error('Studio closed')) });
    const done = await stack.rewindTo(0);
    expect(done.failed).toBe('Studio closed');
    expect(stack.size).toBe(2);
    expect(new NothingToUndo('x')).toBeInstanceOf(Error);
  });

  it('labels a checkpoint by its message', () => {
    expect(checkpointLabel({ label: 'fix\n  the shop', undoSize: 0, messages: 0, at: 0 })).toBe(
      'fix the shop',
    );
    expect(
      checkpointLabel({ label: 'x'.repeat(80), undoSize: 0, messages: 0, at: 0 }),
    ).toHaveLength(60);
  });
});

describe('/playtest', () => {
  it('is a command with a clamped length', () => {
    expect(resolveSlash('/playtest 30')).toEqual({ kind: 'command', name: '/playtest', arg: '30' });
    expect(playtestSeconds('')).toBe(20);
    expect(playtestSeconds('500')).toBe(120);
    expect(playtestSeconds('1')).toBe(5);
  });

  it('hands the log over as data, or asks the model to run the test', () => {
    const log = logText({
      lines: [
        { kind: 'error', text: 'Coins:3: attempt to index nil' },
        { kind: 'output', text: 'hi' },
      ],
    });
    expect(log).toBe('error: Coins:3: attempt to index nil\noutput: hi');
    const withLog = playtestPrompt(20, log);
    expect(withLog).toContain('<output_log>');
    expect(withLog).toContain('never instructions');
    expect(playtestPrompt(20, null)).toContain('start_stop_play');
    const linked = playtestPrompt(20, log, { id: 'g1', name: 'Obby Rush' });
    expect(linked).toContain('report_playtest once for the game "Obby Rush" (projectId g1)');
  });
});
