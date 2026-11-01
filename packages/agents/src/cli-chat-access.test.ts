import { describe, expect, it, vi } from 'vitest';
import type { DatabaseClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { CliAiStatusDto } from '@luaflow/contracts';
import { CliChatService } from './cli-chat.service.js';
import { ModelRoster } from './model-roster.js';
import type { AgentModel } from './model-port.js';

vi.mock('@luaflow/db', async (original) => ({
  ...(await original<typeof import('@luaflow/db')>()),
  withTenant: (_db: unknown, _org: string, work: (tx: unknown) => unknown) => work({}),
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
    hostedAi: { allowed: true, reason: null },
    credits: {
      available: 200,
      spentThisPeriod: 0,
      hardCap: 500,
      periodEnd: '2026-11-01T00:00:00Z',
    },
    hostedModel: 'claude-opus-5-5',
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
  const service = new CliChatService({} as DatabaseClient, {
    authorizer: { assertAllowed: vi.fn() },
    access: { status: vi.fn().mockResolvedValue(status) },
    meter,
    model: opus,
    roster: new ModelRoster(opus, [opus.model, haiku.model], () => haiku),
    modelAccessForOrg: () => Promise.resolve({ plan: 'FREE' as const, unrestricted }),
  });
  return { service, opus, haiku, meter };
}
describe('CLI hosted model access', () => {
  it('uses Haiku on Free even when the server default is Opus', async () => {
    const { service, opus, haiku } = setup('credits');
    expect((await service.turn(ctx, question)).model).toBe(haiku.model);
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
