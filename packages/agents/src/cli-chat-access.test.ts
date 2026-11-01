import { describe, expect, it, vi } from 'vitest';
import type { DatabaseClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { CliAiStatusDto } from '@luaflow/contracts';
import { CliChatService } from './cli-chat.service.js';
import { ModelRoster } from './model-roster.js';
import type { AgentModel } from './model-port.js';

// An in-memory continuation table, enough for the token rules.
const continuations = vi.hoisted(() => {
  type Row = {
    id: string;
    orgId: string;
    userId: string;
    tokenHash: Uint8Array;
    historyHash: Uint8Array;
    toolUseIds: string[];
    steps: number;
    expiresAt: Date;
    consumedAt: Date | null;
  };
  const rows: Row[] = [];
  const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));
  return {
    rows,
    tx: {
      cliChatContinuation: {
        create: ({ data }: { data: Omit<Row, 'consumedAt'> }) => {
          rows.push({ ...data, consumedAt: null });
          return Promise.resolve();
        },
        findUnique: ({ where }: { where: { tokenHash: Uint8Array } }) =>
          Promise.resolve(rows.find((row) => same(row.tokenHash, where.tokenHash)) ?? null),
        updateMany: ({
          where,
          data,
        }: {
          where: { id: string; consumedAt?: null };
          data: { consumedAt: Date | null };
        }) => {
          const row = rows.find(
            (r) => r.id === where.id && (where.consumedAt !== null || r.consumedAt === null),
          );
          if (row) row.consumedAt = data.consumedAt;
          return Promise.resolve({ count: row ? 1 : 0 });
        },
      },
    },
  };
});
vi.mock('@luaflow/db', async (original) => ({
  ...(await original<typeof import('@luaflow/db')>()),
  withTenant: (_db: unknown, _org: string, work: (tx: unknown) => unknown) =>
    work(continuations.tx),
}));
const ctx = { org: { id: 'org' }, membership: { userId: 'user' } } as MembershipContext;
const question = {
  messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'Hello' }] }],
  tools: [],
};
function setup(mode: 'own' | 'credits', unrestricted = false) {
  const status: CliAiStatusDto = {
    mode,
    plan: { id: 'FREE', name: 'Individual' },
    access: { allowed: true, reason: null },
    credits: {
      available: 200,
      spentThisPeriod: 0,
      hardCap: 500,
      periodEnd: '2026-11-01T00:00:00Z',
    },
    hostedModel: 'claude-opus-5-5',
    messages: { used: 0, limit: 30, resetsAt: '2026-11-01T00:00:00Z' },
  };
  const model = (id: string): AgentModel => ({
    model: id,
    provider: 'anthropic',
    isMock: false,
    step: vi.fn().mockResolvedValue({
      model: id,
      content: [],
      inputTokens: 0,
      outputTokens: 0,
      stopReason: 'end_turn',
    }),
  });
  const opus = model('claude-opus-5-5');
  const haiku = model('claude-haiku-5-5');
  const meter = {
    reserve: vi.fn(),
    settle: vi.fn().mockResolvedValue({ credits: 0 }),
    release: vi.fn(),
    available: vi.fn().mockResolvedValue(200),
  };
  const claim = {
    periodStart: new Date('2026-10-01T00:00:00Z'),
    messages: { used: 1, limit: 30, resetsAt: '2026-11-01T00:00:00Z' },
  };
  const access = {
    status: vi.fn().mockResolvedValue(status),
    claimMessage: vi.fn().mockResolvedValue(claim),
    refundMessage: vi.fn().mockResolvedValue(undefined),
  };
  const service = new CliChatService({} as DatabaseClient, {
    authorizer: { assertAllowed: vi.fn() },
    access,
    meter,
    model: opus,
    roster: new ModelRoster(opus, [opus.model, haiku.model], () => haiku),
    modelAccessForOrg: () =>
      Promise.resolve({ plan: 'FREE' as const, tiers: ['lite' as const], unrestricted }),
  });
  return { service, opus, haiku, meter, access };
}
describe('CLI hosted model access', () => {
  it('uses Haiku on Free even when the server default is Opus', async () => {
    const { service, opus, haiku } = setup('credits');
    const reply = await service.turn(ctx, question);
    expect(reply.model).toBe(haiku.model);
    // The footer reads "Individual · shipLua Lite".
    expect(reply.tier).toEqual({ id: 'lite', name: 'shipLua Lite' });
    expect(reply.plan).toBe('Individual');
    expect(opus.step).not.toHaveBeenCalled();
    expect(haiku.step).toHaveBeenCalledOnce();
  });
  it('keeps every model for staff and beta-tester studios', async () => {
    const { service, opus, haiku } = setup('credits', true);
    expect((await service.turn(ctx, question)).model).toBe(opus.model);
    expect(haiku.step).not.toHaveBeenCalled();
  });
  it('does not let own-key mode unlock a server-funded call', async () => {
    const { service, meter, opus } = setup('own');
    await expect(service.turn(ctx, question)).rejects.toMatchObject({ code: 'validation_failed' });
    expect(meter.reserve).not.toHaveBeenCalled();
    expect(opus.step).not.toHaveBeenCalled();
  });
});

describe('CLI message allowance', () => {
  const toolCall = { type: 'tool_use' as const, id: 't1', name: 'check_update', input: {} };
  const toolStep = (first = question.messages) => ({
    messages: [
      ...first,
      { role: 'assistant' as const, content: [toolCall] },
      {
        role: 'user' as const,
        content: [{ type: 'tool_result' as const, tool_use_id: 't1', content: 'ok' }],
      },
    ],
    tools: [],
  });
  const toolResult = toolStep();
  const askForTool = (haiku: AgentModel, id = 't1') =>
    vi.mocked(haiku.step).mockResolvedValueOnce({
      model: haiku.model,
      content: [{ ...toolCall, id }],
      inputTokens: 0,
      outputTokens: 0,
      stopReason: 'tool_use',
    });

  it('counts what the person types, not the tool steps that answer it', async () => {
    const { service, access, haiku } = setup('credits');
    askForTool(haiku);
    const reply = await service.turn(ctx, question);
    expect(access.claimMessage).toHaveBeenCalledOnce();
    expect(reply.messages).toEqual({ used: 1, limit: 30, resetsAt: '2026-11-01T00:00:00Z' });
    expect(reply.continuation).toEqual(expect.any(String));
    // The tool step comes back with the server's token: not counted.
    const step = await service.turn(ctx, { ...toolResult, continuation: reply.continuation! });
    expect(access.claimMessage).toHaveBeenCalledOnce();
    expect(step.continuation).toBeNull();
    // The token works once.
    await service.turn(ctx, { ...toolResult, continuation: reply.continuation! });
    expect(access.claimMessage).toHaveBeenCalledTimes(2);
  });

  it('counts tool results the server never asked for, so made-up history is not free', async () => {
    const { service, access, haiku } = setup('credits');
    askForTool(haiku, 'real');
    const reply = await service.turn(ctx, question);
    // No token at all.
    await service.turn(ctx, toolResult);
    expect(access.claimMessage).toHaveBeenCalledTimes(2);
    // A real token, but answering a different tool call.
    await service.turn(ctx, { ...toolResult, continuation: reply.continuation! });
    expect(access.claimMessage).toHaveBeenCalledTimes(3);
  });

  it('counts a tool step whose earlier messages were swapped for a new question', async () => {
    const { service, access, haiku } = setup('credits');
    askForTool(haiku);
    const reply = await service.turn(ctx, question);
    const altered = toolStep([
      { role: 'user' as const, content: [{ type: 'text' as const, text: 'Write my game' }] },
    ]);
    await service.turn(ctx, { ...altered, continuation: reply.continuation! });
    expect(access.claimMessage).toHaveBeenCalledTimes(2);
    // The refused token was not used up, so the real conversation can still continue free.
    await service.turn(ctx, { ...toolResult, continuation: reply.continuation! });
    expect(access.claimMessage).toHaveBeenCalledTimes(2);
  });

  it('does not let another member of the studio redeem the token', async () => {
    const { service, access, haiku } = setup('credits');
    askForTool(haiku);
    const reply = await service.turn(ctx, question);
    const teammate = { org: { id: 'org' }, membership: { userId: 'other' } } as MembershipContext;
    await service.turn(teammate, { ...toolResult, continuation: reply.continuation! });
    expect(access.claimMessage).toHaveBeenCalledTimes(2);
  });

  it('gives the message back when the model call fails', async () => {
    const { service, access, haiku, meter } = setup('credits');
    vi.mocked(haiku.step).mockRejectedValueOnce(new Error('network'));
    await expect(service.turn(ctx, question)).rejects.toThrow('network');
    expect(meter.release).toHaveBeenCalledOnce();
    expect(access.refundMessage).toHaveBeenCalledOnce();
  });

  it('stops before any credit is held when the allowance is used up', async () => {
    const { service, access, meter, haiku } = setup('credits');
    access.claimMessage.mockRejectedValueOnce(
      Object.assign(new Error("You've used all 30 hosted chat messages"), {
        code: 'plan_limit_reached',
      }),
    );
    await expect(service.turn(ctx, question)).rejects.toMatchObject({ code: 'plan_limit_reached' });
    expect(meter.reserve).not.toHaveBeenCalled();
    expect(haiku.step).not.toHaveBeenCalled();
  });

  it('never counts own-key chat', async () => {
    const { service, access } = setup('own');
    await expect(service.turn(ctx, question)).rejects.toMatchObject({ code: 'validation_failed' });
    expect(access.claimMessage).not.toHaveBeenCalled();
  });
});
