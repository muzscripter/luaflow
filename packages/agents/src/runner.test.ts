import { AppError } from '@luaflow/contracts';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { MockAgentModel } from './mock-model.js';
import {
  FINISH_TOOL,
  type AgentModel,
  type ContentBlock,
  type StepRequest,
  type StepResult,
} from './model-port.js';
import {
  runAgentLoop,
  summarizeInput,
  summarizeOutput,
  type RunnerTool,
  type StepRecord,
} from './runner.js';

const finish = (id = 'f'): ContentBlock => ({
  type: 'tool_use',
  id,
  name: FINISH_TOOL,
  input: {
    headline: 'All quiet',
    conclusion: 'Nothing is overdue.',
    confidence: 'high',
    nextProposals: [],
  },
});
const call = (name: string, input: unknown = {}, id = `c_${name}`): ContentBlock => ({
  type: 'tool_use',
  id,
  name,
  input,
});

/** A model that plays back scripted turns and records what it was sent. */
function scripted(turns: ContentBlock[][]): AgentModel & { requests: StepRequest[] } {
  const requests: StepRequest[] = [];
  return {
    provider: 'mock',
    model: 'scripted',
    isMock: true,
    requests,
    step(request) {
      requests.push({ ...request, messages: [...request.messages] });
      const content = turns[requests.length - 1] ?? [finish()];
      return Promise.resolve<StepResult>({
        content,
        stopReason: 'tool_use',
        model: 'scripted',
        inputTokens: 10,
        outputTokens: 5,
      });
    },
  };
}

function tools(overrides: Partial<Record<string, Partial<RunnerTool>>> = {}): RunnerTool[] {
  const base = (name: string, draft = false): RunnerTool => ({
    name,
    description: `${name} tool`,
    inputSchema: { type: 'object' },
    input: z.object({ q: z.string().optional() }).strict(),
    draft,
    run: vi.fn(() => Promise.resolve([{ id: 1 }, { id: 2 }])),
    ...overrides[name],
  });
  return [base('list_tasks'), base('list_releases'), base('draft_task', true)];
}

async function run(model: AgentModel, options: Partial<Parameters<typeof runAgentLoop>[0]> = {}) {
  const steps: StepRecord[] = [];
  const result = await runAgentLoop({
    model,
    tools: tools(),
    gate: () => ({ allow: true }),
    system: 'sys',
    user: 'Begin.',
    onStep: (step) => {
      steps.push(step);
      return Promise.resolve();
    },
    ...options,
  });
  return { result, steps };
}

describe('runAgentLoop', () => {
  it('runs allowed tools, feeds results back and ends on finish_run', async () => {
    const model = scripted([
      [{ type: 'text', text: 'Checking tasks.' }, call('list_tasks', { q: 'lag' })],
      [finish()],
    ]);
    const { result, steps } = await run(model);
    expect(result).toMatchObject({
      outcome: 'finished',
      answer: { headline: 'All quiet', confidence: 'high' },
      toolCalls: 1,
      proposals: 0,
      inputTokens: 20,
      outputTokens: 10,
    });
    expect(steps.map((s) => [s.kind, s.toolName, s.decision])).toEqual([
      ['MODEL', undefined, undefined],
      ['TOOL', 'list_tasks', 'ALLOWED'],
      ['MODEL', undefined, undefined],
    ]);
    expect(steps[0]?.outputSummary).toBe('Checking tasks.');
    expect(steps[1]).toMatchObject({ inputSummary: { q: 'lag' }, outputSummary: '2 items' });
    const second = model.requests[1]!;
    expect(second.messages).toHaveLength(3);
    expect(second.messages[2]?.content[0]).toMatchObject({
      type: 'tool_result',
      tool_use_id: 'c_list_tasks',
    });
    expect(second.tools.map((t) => t.name)).toContain(FINISH_TOOL);
  });

  it('records a denied call, never runs it, and tells the model', async () => {
    const list = tools();
    const model = scripted([[call('draft_task', { q: 'x' })], [finish()]]);
    const { result, steps } = await run(model, {
      tools: list,
      gate: (tool) => (tool.draft ? { allow: false, reason: 'no task.write' } : { allow: true }),
    });
    expect(result.outcome).toBe('finished');
    expect(list[2]?.run).not.toHaveBeenCalled();
    expect(steps[1]).toMatchObject({
      kind: 'PROPOSAL',
      decision: 'DENIED',
      outputSummary: 'no task.write',
    });
    const reply = model.requests[1]?.messages[2]?.content[0];
    expect(reply).toMatchObject({ type: 'tool_result', is_error: true });
    expect((reply as { content: string }).content).toContain('Not allowed');
  });

  it('caps tool calls and proposals, then still finishes', async () => {
    const list = tools();
    const model = scripted([
      [call('list_tasks', {}, 'a'), call('list_tasks', {}, 'b'), call('list_tasks', {}, 'c')],
      [call('draft_task', {}, 'd'), call('draft_task', {}, 'e')],
      [finish()],
    ]);
    const { result, steps } = await run(model, {
      tools: list,
      caps: { maxToolCalls: 4, maxProposals: 1 },
    });
    expect(result).toMatchObject({ outcome: 'finished', toolCalls: 5, proposals: 1 });
    const decisions = steps.filter((s) => s.kind !== 'MODEL').map((s) => s.decision);
    expect(decisions).toEqual(['ALLOWED', 'ALLOWED', 'ALLOWED', 'ALLOWED', 'DENIED']);
    expect(steps.at(-2)?.outputSummary).toContain('limit of 4 tool calls');
    expect(list[2]?.run).toHaveBeenCalledTimes(1);
  });

  it('turns invalid arguments and service errors into tool errors, not run failures', async () => {
    const list = tools({
      list_releases: {
        run: vi.fn(() => Promise.reject(new AppError('not_found', 'Release not found.'))),
      },
    });
    const model = scripted([
      [call('list_tasks', { nope: 1 }), call('list_releases'), call('ghost')],
      [finish()],
    ]);
    const { result, steps } = await run(model, { tools: list });
    expect(result.outcome).toBe('finished');
    expect(steps[1]).toMatchObject({ toolName: 'list_tasks', isError: true });
    expect(steps[1]?.outputSummary).toContain('Invalid arguments');
    expect(steps[2]).toMatchObject({
      toolName: 'list_releases',
      isError: true,
      outputSummary: 'Release not found.',
    });
    const results = model.requests[1]?.messages[2]?.content as {
      content: string;
      is_error?: boolean;
    }[];
    expect(results.map((r) => r.is_error)).toEqual([true, true, true]);
    expect(results[2]?.content).toContain('Unknown tool');
  });

  it('rethrows unexpected tool errors so the job system sees them', async () => {
    const list = tools({ list_tasks: { run: () => Promise.reject(new Error('db down')) } });
    await expect(run(scripted([[call('list_tasks')]]), { tools: list })).rejects.toThrow('db down');
  });

  it('fails when the model never finishes, after nudging a text-only turn once', async () => {
    const model = scripted([
      [{ type: 'text', text: 'Done I think.' }],
      [call('list_tasks')],
      [call('list_tasks')],
    ]);
    const { result } = await run(model, { caps: { maxModelSteps: 3 } });
    expect(result).toMatchObject({ outcome: 'failed', toolCalls: 2 });
    expect((result as { message: string }).message).toContain('3 steps');
    expect(model.requests[1]?.messages[2]?.content[0]).toMatchObject({ type: 'text' });
  });

  it('rejects a malformed finish and lets the model try again', async () => {
    const model = scripted([
      [{ type: 'tool_use', id: 'bad', name: FINISH_TOOL, input: { headline: 'x' } }],
      [finish()],
    ]);
    const { result } = await run(model);
    expect(result.outcome).toBe('finished');
    const reply = model.requests[1]?.messages[2]?.content[0] as { content: string };
    expect(reply.content).toContain('Invalid finish_run');
  });

  it('runs the demo model end to end without proposing anything', async () => {
    const list = tools();
    const { result, steps } = await run(new MockAgentModel(0), { tools: list });
    expect(result).toMatchObject({ outcome: 'finished', proposals: 0, toolCalls: 1 });
    expect((result as { answer: { headline: string } }).answer.headline).toContain('Demo');
    expect(steps.filter((s) => s.kind === 'TOOL')).toHaveLength(1);
    expect(list[2]?.run).not.toHaveBeenCalled();
  });
});

describe('summaries', () => {
  it('keeps ids and counts, never bodies', () => {
    expect(
      summarizeInput({
        projectId: 'p1',
        status: ['OPEN', 'TODO'],
        n: 3,
        deep: { a: 1 },
        long: 'x'.repeat(100),
      }),
    ).toEqual({
      projectId: 'p1',
      status: '2 items',
      n: 3,
      deep: 'object',
      long: `${'x'.repeat(79)}…`,
    });
    expect(summarizeInput('nope')).toEqual({});
    expect(summarizeOutput([1])).toBe('1 item');
    expect(summarizeOutput({ items: [] })).toBe('0 items');
    expect(summarizeOutput({ title: 'Fix lag' })).toBe('Fix lag');
    expect(summarizeOutput(null)).toBe('ok');
  });
});
