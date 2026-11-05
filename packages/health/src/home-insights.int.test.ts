import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { CreditsService, studioAiMode } from '@luaflow/billing';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { OrgsService } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import {
  HomeInsightsService,
  type HomeInsightsMeter,
  type HomeInsightsOptions,
  type InsightWriter,
} from './home-insights.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const request = { ipAddress: '198.51.100.9', userAgent: 'vitest', requestId: 'home-insights' };
const NOW = new Date('2026-11-04T06:00:00Z');
const DAY = '2026-11-04';

// Free has no shipLua AI by default; these tests give it credits to exercise the hold and charge.
const credits = new CreditsService(db, {
  clock: () => NOW,
  maxConcurrentJobs: 10,
  aiTerms: { FREE: { monthlyCredits: 200 } },
});

afterAll(async () => {
  await db.$disconnect();
});

/** A studio with one game whose players fell from 1,000 to 800 a day, and crashes doubled. */
async function studio(name = 'Tower Rush') {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `hi-${randomUUID()}@example.com`, displayName: 'Owner' },
  });
  const created = await orgs.createOrg(
    user,
    { name: 'Insights', slug: `hi-${randomUUID().slice(0, 12)}` },
    request,
  );
  const ctx = await orgs.getMembershipContext(created.org.id, user.id);
  const orgId = ctx.org.id;
  const projectId = uuidv7();
  await withTenant(db, orgId, async (tx) => {
    await tx.project.create({ data: { id: projectId, orgId, name, createdById: user.id } });
    const rows = [];
    for (let i = 0; i < 14; i++) {
      const bucketTime = new Date(Date.parse('2026-10-21T00:00:00Z') + i * 86_400_000);
      for (const [metric, before, after] of [
        ['DailyActiveUsers', 1000, 800],
        ['ClientCrashRate15m', 1, 2],
      ] as const) {
        rows.push({
          id: uuidv7(),
          orgId,
          projectId,
          metric,
          granularity: 'OneDay',
          breakdown: '',
          bucketTime,
          value: i < 7 ? before : after,
          status: 'Valid',
          isMock: true,
          fetchedAt: NOW,
        });
      }
    }
    await tx.metricObservation.createMany({ data: rows });
  });
  return { ctx, orgId, projectId, userId: user.id };
}

function recordingMeter() {
  const calls: string[] = [];
  const meter: HomeInsightsMeter = {
    reserve: (_tx, _orgId, input) => {
      calls.push(`reserve:${input.refId}`);
      return Promise.resolve();
    },
    settle: (_tx, _orgId, input) => {
      calls.push(`settle:${input.usage.inputTokens}+${input.usage.outputTokens}`);
      return Promise.resolve({ credits: 1 });
    },
    release: (_tx, _orgId, _purpose, refId) => {
      calls.push(`release:${refId}`);
      return Promise.resolve();
    },
  };
  return { calls, meter };
}

function writer(answer: (user: string) => string | Error) {
  const prompts: string[] = [];
  const w: InsightWriter = {
    model: 'test-model',
    write: ({ user }) => {
      prompts.push(user);
      const text = answer(user);
      if (text instanceof Error) return Promise.reject(text);
      return Promise.resolve({ text, inputTokens: 300, outputTokens: 80, model: 'test-model' });
    },
  };
  return { prompts, writer: w };
}

const service = (options: Partial<HomeInsightsOptions>) =>
  new HomeInsightsService(db, orgs, {
    writer: null,
    dailyTokens: 6000,
    maxOutputTokens: 600,
    hostedAi: () => Promise.resolve(true),
    clock: () => NOW,
    ...options,
  });

describe('HomeInsightsService', () => {
  it('writes the day once: AI words and order, numbers from code, credits settled', async () => {
    const { ctx, orgId, projectId } = await studio();
    const { calls, meter } = recordingMeter();
    const playersKey = `metric:${projectId}:DailyActiveUsers`;
    const w = writer(() =>
      JSON.stringify({
        cards: [
          {
            key: playersKey,
            title: 'Fewer players this week',
            why: 'Fewer players means less reach on Roblox Home.',
            next: 'Open engagement and check which days dropped.',
          },
        ],
      }),
    );
    const s = service({ writer: w.writer, meter });

    expect(await s.runDaily(orgId, DAY)).toMatchObject({
      status: 'stored',
      cards: 2,
      source: 'ai',
    });
    expect(await s.runDaily(orgId, DAY)).toEqual({ status: 'exists' });
    expect(w.prompts).toHaveLength(1);
    expect(w.prompts[0]).toContain('Tower Rush');
    expect(calls).toEqual([expect.stringMatching(/^reserve:/), 'settle:300+80']);

    const today = await s.today(ctx);
    expect(today.day).toBe(DAY);
    expect(today.cards.map((c) => [c.key, c.source])).toEqual([
      [playersKey, 'ai'],
      [`metric:${projectId}:ClientCrashRate15m`, 'template'],
    ]);
    expect(today.cards[0]).toMatchObject({
      title: 'Fewer players this week',
      tone: 'watch',
      group: 'engagement',
      isMock: true,
      helpful: null,
      evidencePath: `/experiences/${projectId}/engagement`,
      facts: { valueText: '800', change: -0.2, period: 'vs the 7 days before' },
    });
    const stored = await withTenant(db, orgId, (tx) =>
      tx.homeInsightDay.findFirstOrThrow({ where: { orgId } }),
    );
    expect(stored).toMatchObject({ source: 'ai', model: 'test-model', inputTokens: 300 });
  });

  it('uses template words when the plan has no hosted AI, the answer is bad, or the call fails', async () => {
    const off = await studio();
    const noPlan = writer(() => '{}');
    expect(
      await service({ writer: noPlan.writer, hostedAi: () => Promise.resolve(false) }).runDaily(
        off.orgId,
        DAY,
      ),
    ).toMatchObject({ status: 'stored', source: 'template', reason: 'plan' });
    expect(noPlan.prompts).toHaveLength(0);

    const bad = await studio();
    const junk = writer(() => 'I think {"cards": [{"key": "x"}]}');
    expect(await service({ writer: junk.writer }).runDaily(bad.orgId, DAY)).toMatchObject({
      source: 'template',
      reason: 'bad_answer',
    });

    const failing = await studio();
    const { calls, meter } = recordingMeter();
    const down = writer(() => new Error('Anthropic answered 529'));
    expect(
      await service({ writer: down.writer, meter }).runDaily(failing.orgId, DAY),
    ).toMatchObject({
      source: 'template',
      reason: 'ai_failed',
    });
    expect(calls.map((c) => c.split(':')[0])).toEqual(['reserve', 'release']);
    const cards = (await service({}).today(failing.ctx)).cards;
    expect(cards.map((c) => c.title)).toEqual([
      'Crash rate up this week',
      'Daily active users down this week',
    ]);
  });

  it('keeps the hard cap and falls back when credits run out', async () => {
    const tight = await studio();
    const w = writer(() => '{}');
    expect(
      await service({ writer: w.writer, dailyTokens: 300, maxOutputTokens: 600 }).runDaily(
        tight.orgId,
        DAY,
      ),
    ).toMatchObject({ source: 'template', reason: 'over_cap' });

    const broke = await studio();
    const meter: HomeInsightsMeter = {
      reserve: () => Promise.reject(new AppError('plan_limit_reached', 'Out of credits.')),
      settle: () => Promise.resolve(),
      release: () => Promise.resolve(),
    };
    expect(await service({ writer: w.writer, meter }).runDaily(broke.orgId, DAY)).toMatchObject({
      source: 'template',
      reason: 'credits',
    });
    expect(w.prompts).toHaveLength(0);
  });

  it('rates, dismisses, and hides cards from other studios', async () => {
    const { ctx, orgId } = await studio();
    const s = service({});
    await s.runDaily(orgId, DAY);
    const [first, second] = (await s.today(ctx)).cards;
    expect(await s.rate(ctx, first!.id, true)).toEqual({ helpful: true });
    await s.dismiss(ctx, second!.id);
    const after = (await s.today(ctx)).cards;
    expect(after.map((c) => [c.id, c.helpful])).toEqual([[first!.id, true]]);

    const stranger = await studio('Obby');
    await expect(s.dismiss(stranger.ctx, first!.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(s.rate(stranger.ctx, first!.id, false)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect((await s.today(stranger.ctx)).cards).toEqual([]);
  });

  it('queues a studio once a day and recovers a claimed day without cards', async () => {
    const { ctx, orgId } = await studio();
    const s = service({});
    const queued: string[] = [];
    await s.due((id, day) => {
      if (id === orgId) queued.push(day);
      return Promise.resolve();
    });
    expect(queued).toEqual([DAY]);

    // A crash between the claim and the cards: the retry stores template words, no AI call.
    await withTenant(db, orgId, (tx) =>
      tx.homeInsightDay.create({
        data: { id: uuidv7(), orgId, day: new Date(`${DAY}T00:00:00Z`), source: 'template' },
      }),
    );
    const w = writer(() => '{}');
    expect(await service({ writer: w.writer }).runDaily(orgId, DAY)).toMatchObject({
      status: 'stored',
      source: 'template',
      reason: 'retry',
    });
    expect(w.prompts).toHaveLength(0);
    expect((await s.today(ctx)).cards).toHaveLength(2);

    queued.length = 0;
    await s.due((id, day) => {
      if (id === orgId) queued.push(day);
      return Promise.resolve();
    });
    expect(queued).toEqual([]);
  });

  describe('credit holds and AI mode', () => {
    const usedWriter = (): InsightWriter => ({
      model: 'claude-opus-5-5',
      write: () =>
        Promise.resolve({
          text: '{}',
          inputTokens: 300,
          outputTokens: 80,
          model: 'claude-opus-5-5',
        }),
    });
    const failingWriter = (): InsightWriter => ({
      model: 'claude-opus-5-5',
      write: () => Promise.reject(new Error('Anthropic answered 529')),
    });
    /** The real meter, except its first close throws, like a worker dying before the cards. */
    const crashingMeter = (): HomeInsightsMeter => {
      let crashed = false;
      const crash = () => {
        if (crashed) return;
        crashed = true;
        throw new Error('worker died');
      };
      return {
        reserve: (tx, orgId, input) => credits.reserve(tx, orgId, input),
        settle: async (tx, orgId, input) => {
          crash();
          return credits.settle(tx, orgId, input);
        },
        release: async (tx, orgId, purpose, refId, reason) => {
          crash();
          return credits.release(tx, orgId, purpose, refId, reason);
        },
      };
    };
    const ledger = (orgId: string) =>
      withTenant(db, orgId, async (tx) => {
        await credits.lock(tx, orgId);
        const spent = await tx.aiUsageEvent.aggregate({
          where: { orgId },
          _sum: { credits: true },
        });
        return {
          balance: (await credits.balances(tx, orgId)).total,
          held: await credits.heldCredits(tx, orgId),
          spent: spent._sum.credits ?? 0,
          holds: (
            await tx.creditReservation.findMany({ where: { orgId, purpose: 'home_insights' } })
          ).map((r) => r.status),
        };
      });

    it('closes a hold left by a crash: released when the model was not used', async () => {
      const { orgId } = await studio();
      await expect(
        service({ writer: failingWriter(), meter: crashingMeter() }).runDaily(orgId, DAY),
      ).rejects.toThrow('worker died');
      expect(await ledger(orgId)).toMatchObject({ held: 5, holds: ['HELD'] });

      const retry = service({ writer: failingWriter(), meter: credits });
      expect(await retry.runDaily(orgId, DAY)).toMatchObject({
        source: 'template',
        reason: 'retry',
      });
      expect(await retry.runDaily(orgId, DAY)).toEqual({ status: 'exists' });
      expect(await ledger(orgId)).toEqual({ balance: 200, held: 0, spent: 0, holds: ['RELEASED'] });
    });

    it('closes a hold left by a crash: settled at the measured cost when tokens were used', async () => {
      const { orgId } = await studio();
      await expect(
        service({ writer: usedWriter(), meter: crashingMeter() }).runDaily(orgId, DAY),
      ).rejects.toThrow('worker died');
      const day = await withTenant(db, orgId, (tx) =>
        tx.homeInsightDay.findFirstOrThrow({ where: { orgId } }),
      );
      expect(day).toMatchObject({ inputTokens: 300, outputTokens: 80 });

      const prompts: string[] = [];
      const again: InsightWriter = {
        model: 'claude-opus-5-5',
        write: (input) => {
          prompts.push(input.user);
          return usedWriter().write(input);
        },
      };
      expect(await service({ writer: again, meter: credits }).runDaily(orgId, DAY)).toMatchObject({
        source: 'template',
        reason: 'retry',
      });
      expect(prompts).toHaveLength(0);
      const after = await ledger(orgId);
      expect(after).toMatchObject({ held: 0, holds: ['SETTLED'] });
      expect(after.spent).toBeGreaterThan(0);
      expect(after.balance + after.spent).toBe(200);
    });

    it('never charges a studio whose owner chose their own AI key, or that turned AI off', async () => {
      const own = await studio();
      await withTenant(db, own.orgId, (tx) =>
        tx.memberPreference.create({
          data: { orgId: own.orgId, userId: own.userId, aiMode: 'OWN' },
        }),
      );
      const w = writer(() => '{}');
      const s = service({ writer: w.writer, meter: credits, aiMode: studioAiMode });
      expect(await s.runDaily(own.orgId, DAY)).toMatchObject({
        status: 'stored',
        source: 'template',
        reason: 'own_ai',
      });
      expect(w.prompts).toHaveLength(0);
      expect(await ledger(own.orgId)).toEqual({ balance: 200, held: 0, spent: 0, holds: [] });

      const paying = await studio();
      await withTenant(db, paying.orgId, (tx) =>
        tx.memberPreference.create({
          data: { orgId: paying.orgId, userId: paying.userId, aiMode: 'CREDITS' },
        }),
      );
      const used = service({ writer: usedWriter(), meter: credits, aiMode: studioAiMode });
      expect(await used.runDaily(paying.orgId, DAY)).toMatchObject({ status: 'stored' });
      const charged = await ledger(paying.orgId);
      expect(charged).toMatchObject({ held: 0, holds: ['SETTLED'] });
      expect(charged.spent).toBeGreaterThan(0);

      const off = await studio();
      await withTenant(db, off.orgId, (tx) =>
        tx.assistantSettings.create({
          data: { orgId: off.orgId, enabled: false, updatedById: off.userId },
        }),
      );
      expect(await s.runDaily(off.orgId, DAY)).toMatchObject({ reason: 'assistant_off' });
      expect(w.prompts).toHaveLength(0);
      expect((await ledger(off.orgId)).holds).toEqual([]);
    });
  });
});
