import type { FixSignalDto } from '@luaflow/contracts';
import type { SourceScript } from '@luaflow/guardian';
import { describe, expect, it } from 'vitest';
import { buildFixPrompt } from './fix-prompt.js';
import { selectFixScripts } from './fix-select.js';
import { validateProposals } from './fix-validate.js';
import { MockReviewModel } from './model.js';

const script = (path: string, source: string, side: SourceScript['side'] = 'server') =>
  ({ path, className: 'Script', side, source, disabled: false }) as SourceScript;

const signal: FixSignalDto = {
  id: 'health:r1:crash-rate-rising',
  source: 'health',
  focus: 'client_crash',
  severity: 'high',
  title: 'Client crash rate is rising',
  detail: 'Crashes per 15 minutes rose from 0.4% to 1.1% over 3 days.',
  isMock: false,
};

const LOOP = `local RunService = game:GetService("RunService")
while true do
\tlocal part = Instance.new("Part")
\tpart.Parent = workspace
end`;

describe('fix suggestions', () => {
  it('sends only scripts related to the problem, with secrets masked', () => {
    const picked = selectFixScripts(
      [
        script('StarterPlayer.Loop', `${LOOP}\n-- key sk-abcd1234567890abcdef`, 'client'),
        script('ServerScriptService.Hello', 'print("hello")'),
      ],
      'client_crash',
    );
    expect(picked.scripts.map((s) => s.path)).toEqual(['StarterPlayer.Loop']);
    expect(picked.scripts[0]?.lines.join('\n')).not.toContain('1234567890abcdef');
  });

  it('puts the measured problem and numbered code in the prompt, marked as untrusted', () => {
    const { scripts } = selectFixScripts(
      [script('StarterPlayer.Loop', LOOP, 'client')],
      'client_crash',
    );
    const prompt = buildFixPrompt(signal, scripts);
    expect(prompt.user).toContain('Client crash rate is rising');
    expect(prompt.user).toContain('2| while true do');
    expect(prompt.system).toContain('untrusted data');
  });

  it('keeps only edits whose text occurs exactly once in a script that was sent', () => {
    const { scripts } = selectFixScripts(
      [script('StarterPlayer.Loop', LOOP, 'client')],
      'client_crash',
    );
    const base = { why: 'Could freeze the client.', confidence: 'medium' as const, line: 99 };
    const checked = validateProposals(
      {
        summary: 'A loop never yields.',
        proposals: [
          {
            ...base,
            title: 'Yield',
            scriptPath: 'StarterPlayer.Loop',
            find: 'while true do',
            replace: 'while task.wait() do',
          },
          {
            ...base,
            title: 'Unknown script',
            scriptPath: 'Nope',
            find: 'while true do',
            replace: 'x',
          },
          {
            ...base,
            title: 'Not in script',
            scriptPath: 'StarterPlayer.Loop',
            find: 'while false do',
            replace: 'x',
          },
          { ...base, title: 'Twice', scriptPath: 'StarterPlayer.Loop', find: 'part', replace: 'p' },
          {
            ...base,
            title: 'No change',
            scriptPath: 'StarterPlayer.Loop',
            find: 'end',
            replace: 'end',
          },
          {
            ...base,
            title: 'Secret',
            scriptPath: 'StarterPlayer.Loop',
            find: 'while true do',
            replace: 'sk-••••••',
          },
        ],
      },
      scripts,
    );
    expect(checked.dropped).toBe(5);
    expect(checked.proposals).toEqual([
      expect.objectContaining({ index: 0, title: 'Yield', line: 2, decision: 'pending' }),
    ]);
  });

  it('the demo model proposes a labelled edit that passes validation', async () => {
    const { scripts } = selectFixScripts(
      [script('StarterPlayer.Loop', LOOP, 'client')],
      'client_crash',
    );
    const model = new MockReviewModel();
    const result = await model.suggestFixes({ ...buildFixPrompt(signal, scripts), scripts });
    const checked = validateProposals(result.output, scripts);
    expect(checked.proposals).toHaveLength(1);
    expect(checked.proposals[0]?.title).toMatch(/^Demo/);
    expect(checked.proposals[0]?.replace).toContain('task.wait()');
  });
});
