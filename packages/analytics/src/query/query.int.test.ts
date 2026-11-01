import { randomBytes, randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import {
  AnalyticsQuerySchema,
  AppError,
  DistributionQuerySchema,
  FirstMinutesQuerySchema,
  FunnelQuerySchema,
  PriceSimQuerySchema,
  RetentionQuerySchema,
  type AnalyticsQuery,
} from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { OrgsService, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AnomaliesService } from './anomalies.service.js';
import { DashboardsService } from './dashboards.service.js';
import { PREDEFINED_DASHBOARD_IDS } from './predefined-dashboards.js';
import { AnalyticsQueryService } from './query.service.js';
import { SavedAnalysesService } from './saved.service.js';
import { addDays } from './time.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const orgs = new OrgsService(db, new AuditLogService(db), { send: () => Promise.resolve() });
const request = { ipAddress: '198.51.100.9', userAgent: 'vitest', requestId: 'analytics' };
const NOW = new Date('2026-10-20T12:00:00.000Z');
const clock = () => NOW;
const service = new AnalyticsQueryService(db, orgs, { clock });
// Plan limits are covered in plan-limits e2e; here every funnel may be added.
const saved = new SavedAnalysesService(db, orgs, { assertCanAdd: () => Promise.resolve() });
const dashboards = new DashboardsService(db, orgs, { clock });
const anomalies = new AnomaliesService(db, orgs, { clock });

afterAll(async () => {
  await db.$disconnect();
});

const key = () => randomUUID().replace(/-/g, '');

async function workspace() {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `aq-${randomUUID()}@example.com`, displayName: 'Owner' },
  });
  const created = await orgs.createOrg(
    user,
    { name: 'Analytics', slug: `aq-${randomUUID().slice(0, 12)}` },
    request,
  );
  const ctx = await orgs.getMembershipContext(created.org.id, user.id);
  const projectId = uuidv7();
  await withTenant(db, ctx.org.id, (tx) =>
    tx.project.create({
      data: { id: projectId, orgId: ctx.org.id, name: 'Obby', createdById: user.id },
    }),
  );
  return { ctx, projectId };
}

async function addMember(ctx: MembershipContext, role: 'ANALYST' | 'VIEWER') {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `aq-${randomUUID()}@example.com`, displayName: role },
  });
  await withTenant(db, ctx.org.id, (tx) =>
    tx.membership.create({ data: { id: uuidv7(), orgId: ctx.org.id, userId: user.id, role } }),
  );
  return orgs.getMembershipContext(ctx.org.id, user.id);
}

const p1 = key();
const p2 = key();
const p3 = key();
let main: { ctx: MembershipContext; projectId: string };
let other: { ctx: MembershipContext; projectId: string };

const at = (day: string, time: string) => new Date(`${day}T${time}Z`);

beforeAll(async () => {
  main = await workspace();
  other = await workspace();
  const { ctx, projectId } = main;
  const orgId = ctx.org.id;
  const event = (
    playerKey: string,
    category: string,
    name: string,
    occurredAt: Date,
    extra: {
      value?: number;
      platform?: string;
      country?: string;
      environment?: 'LIVE' | 'TEST';
    } = {},
  ) => ({
    id: uuidv7(),
    orgId,
    projectId,
    environment: extra.environment ?? 'LIVE',
    eventKey: randomUUID(),
    category,
    name,
    playerKey,
    occurredAt,
    value: extra.value ?? null,
    platform: extra.platform ?? null,
    country: extra.country ?? null,
  });
  await withTenant(db, orgId, async (tx) => {
    await tx.analyticsSettings.create({
      data: {
        orgId,
        projectId,
        playerSalt: randomBytes(32),
        firstEventAt: at('2026-10-10', '10:00:00'),
        lastEventAt: at('2026-10-11', '12:00:00'),
      },
    });
    const pc = { platform: 'PC', country: 'US' };
    const phoneUs = { platform: 'Phone', country: 'US' };
    const phoneGb = { platform: 'Phone', country: 'GB' };
    await tx.analyticsEvent.createMany({
      data: [
        event(p1, 'session_start', 'Session', at('2026-10-10', '10:00:00'), pc),
        event(p1, 'funnel', 'Tutorial:Start', at('2026-10-10', '10:01:00'), pc),
        event(p1, 'funnel', 'Tutorial:Step1', at('2026-10-10', '10:05:00'), pc),
        event(p1, 'funnel', 'Tutorial:Finish', at('2026-10-10', '10:20:00'), pc),
        event(p1, 'purchase', 'GamePass:1', at('2026-10-10', '10:30:00'), { ...pc, value: 100 }),
        event(p1, 'session_end', 'Session', at('2026-10-10', '10:40:00'), { ...pc, value: 600 }),
        event(p2, 'session_start', 'Session', at('2026-10-10', '11:00:00'), phoneUs),
        event(p2, 'funnel', 'Tutorial:Start', at('2026-10-10', '11:01:00'), phoneUs),
        event(p2, 'funnel', 'Tutorial:Step1', at('2026-10-10', '11:11:00'), phoneUs),
        event(p2, 'session_end', 'Session', at('2026-10-10', '11:20:00'), {
          ...phoneUs,
          value: 300,
        }),
        event(p3, 'session_start', 'Session', at('2026-10-11', '09:00:00'), phoneGb),
        event(p3, 'funnel', 'Tutorial:Start', at('2026-10-11', '09:01:00'), phoneGb),
        event(p3, 'purchase', 'DevProduct:5', at('2026-10-11', '09:30:00'), {
          ...phoneGb,
          value: 25,
        }),
        event(p3, 'error', 'Script:Shop', at('2026-10-11', '09:31:00'), phoneGb),
        event(p1, 'session_start', 'Session', at('2026-10-11', '12:00:00'), pc),
        // TEST traffic never shows up in LIVE numbers.
        event(key(), 'session_start', 'Session', at('2026-10-10', '12:00:00'), {
          ...pc,
          environment: 'TEST',
        }),
        // Someone playing right now (for realtime).
        event(p1, 'design', 'Shop:Open', new Date(NOW.getTime() - 60_000), pc),
      ],
    });
    const player = (playerKey: string, first: string, last: string, extra: object) => ({
      orgId,
      projectId,
      playerKey,
      firstSeenAt: at(first, '09:00:00'),
      lastSeenAt: at(last, '12:00:00'),
      ...extra,
    });
    await tx.analyticsPlayer.createMany({
      data: [
        player(p1, '2026-10-10', '2026-10-11', {
          sessions: 2,
          playtimeSeconds: 600,
          purchases: 1,
          robuxSpent: 100,
          platform: 'PC',
          country: 'US',
          attributes: { level: 5 },
        }),
        player(p2, '2026-10-10', '2026-10-10', {
          sessions: 1,
          playtimeSeconds: 300,
          platform: 'Phone',
          country: 'US',
          attributes: { level: 2 },
        }),
        player(p3, '2026-10-11', '2026-10-11', {
          sessions: 1,
          purchases: 1,
          robuxSpent: 25,
          platform: 'Phone',
          country: 'GB',
          attributes: { level: 'n/a' },
        }),
      ],
    });
    const day = (playerKey: string, d: string, cohort: string, extra: object = {}) => ({
      orgId,
      projectId,
      playerKey,
      day: new Date(`${d}T00:00:00Z`),
      cohortDay: new Date(`${cohort}T00:00:00Z`),
      sessions: 1,
      ...extra,
    });
    await tx.analyticsPlayerDay.createMany({
      data: [
        day(p1, '2026-10-10', '2026-10-10', {
          playtimeSeconds: 600,
          purchases: 1,
          robuxSpent: 100,
        }),
        day(p1, '2026-10-11', '2026-10-10'),
        day(p2, '2026-10-10', '2026-10-10', { playtimeSeconds: 300 }),
        day(p3, '2026-10-11', '2026-10-11', { purchases: 1, robuxSpent: 25 }),
      ],
    });
    // Roblox numbers from the labelled demo connection.
    const observations = Array.from({ length: 22 }, (_, i) => {
      const d = addDays('2026-09-28', i);
      return {
        id: uuidv7(),
        orgId,
        projectId,
        metric: 'DailyActiveUsers',
        granularity: 'OneDay',
        breakdown: '',
        bucketTime: new Date(`${d}T00:00:00Z`),
        value: d === '2026-10-19' ? 400 : 100 + (i % 3),
        status: 'Valid',
        isMock: true,
        fetchedAt: NOW,
      };
    });
    await tx.metricObservation.createMany({
      data: [
        ...observations,
        {
          id: uuidv7(),
          orgId,
          projectId,
          metric: 'ForwardD1Retention',
          granularity: 'OneDay',
          breakdown: '',
          bucketTime: new Date('2026-10-10T00:00:00Z'),
          value: 0.3,
          status: 'Valid',
          isMock: true,
          fetchedAt: NOW,
        },
      ],
    });
  });
});

const q = (input: Partial<AnalyticsQuery> & { metric: AnalyticsQuery['metric'] }) =>
  AnalyticsQuerySchema.parse({ from: '2026-10-10', to: '2026-10-12', ...input });
const values = (series: { points: { value: number | null }[] } | undefined) =>
  series?.points.map((p) => p.value);
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );

describe('analytics queries', () => {
  it('counts SDK users, new and returning users, revenue and errors by UTC day', async () => {
    const { ctx, projectId } = main;
    const active = await service.query(ctx, projectId, q({ metric: 'sdk.active_users' }));
    expect(values(active.series[0])).toEqual([2, 2, 0]);
    expect(active.series[0]?.total).toBe(3);
    expect(active.meta).toMatchObject({ source: 'sdk', emptyReason: null, isDemo: false });
    expect(active.meta.freshAt).toBe('2026-10-11T12:00:00.000Z');

    const fresh = await service.query(ctx, projectId, q({ metric: 'sdk.new_users' }));
    expect(values(fresh.series[0])).toEqual([2, 1, 0]);
    const back = await service.query(ctx, projectId, q({ metric: 'sdk.returning_users' }));
    expect(values(back.series[0])).toEqual([0, 1, 0]);
    const revenue = await service.query(ctx, projectId, q({ metric: 'sdk.revenue_robux' }));
    expect(values(revenue.series[0])).toEqual([100, 25, 0]);
    expect(revenue.series[0]?.total).toBe(125);
    const length = await service.query(ctx, projectId, q({ metric: 'sdk.avg_session_seconds' }));
    expect(values(length.series[0])).toEqual([450, null, null]);
    const errors = await service.query(ctx, projectId, q({ metric: 'sdk.errors' }));
    expect(errors.series[0]?.total).toBe(1);
  });

  it('splits by platform, filters by country and matches event names', async () => {
    const { ctx, projectId } = main;
    const split = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.active_users', split: 'platform' }),
    );
    expect(split.series.map((s) => s.key).sort()).toEqual(['PC', 'Phone']);
    expect(values(split.series.find((s) => s.key === 'Phone'))).toEqual([1, 1, 0]);

    const top1 = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.active_users', split: 'country', splitLimit: 1 }),
    );
    expect(top1.series.map((s) => s.key)).toEqual(['US', 'Other']);
    expect(values(top1.series[1])).toEqual([0, 1, 0]);

    const gb = await service.query(
      ctx,
      projectId,
      q({
        metric: 'sdk.active_users',
        filters: [{ dimension: 'country', op: 'in', values: ['GB'] }],
      }),
    );
    expect(values(gb.series[0])).toEqual([0, 1, 0]);

    const tutorial = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.event_count', event: { category: 'funnel', name: 'Tutorial' } }),
    );
    expect(values(tutorial.series[0])).toEqual([5, 1, 0]);
    const finish = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.event_users', event: { category: 'funnel', name: 'Tutorial:Finish' } }),
    );
    expect(finish.series[0]?.total).toBe(1);
    // A LIKE wildcard in the name matches literally only.
    const wildcard = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.event_count', event: { category: 'funnel', name: 'Tut%' } }),
    );
    expect(wildcard.series[0]?.total).toBe(0);
  });

  it('serves hourly buckets, previous-period comparison and TEST traffic separately', async () => {
    const { ctx, projectId } = main;
    const hourly = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.sessions', granularity: 'hour', to: '2026-10-10' }),
    );
    expect(hourly.series[0]?.points).toHaveLength(24);
    expect(hourly.series[0]?.points[10]).toEqual({
      t: '2026-10-10T10:00:00.000Z',
      value: 1,
      status: null,
    });
    const compared = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.active_users', compare: 'previous_period' }),
    );
    expect(compared.compare?.[0]?.points[0]?.t).toBe('2026-10-07T00:00:00.000Z');
    expect(values(compared.compare?.[0])).toEqual([0, 0, 0]);
    const test = await service.query(
      ctx,
      projectId,
      q({ metric: 'sdk.active_users', environment: 'TEST' }),
    );
    expect(values(test.series[0])).toEqual([1, 0, 0]);
  });

  it('reads Roblox metrics from the cache with status and demo labels', async () => {
    const { ctx, projectId } = main;
    const dau = await service.query(
      ctx,
      projectId,
      q({ metric: 'DailyActiveUsers', split: 'platform' }),
    );
    expect(dau.series[0]?.points[0]?.status).toBe('Valid');
    expect(dau.meta).toMatchObject({ source: 'roblox', isDemo: true, emptyReason: null });
    expect(dau.meta.notes.length).toBeGreaterThan(0);
    const visits = await service.query(ctx, projectId, q({ metric: 'Visits' }));
    expect(visits.meta.emptyReason).toBe('no_roblox_connection');
    expect(values(visits.series[0])).toEqual([null, null, null]);
  });

  it('says why there is no data when the SDK was never installed', async () => {
    const { ctx, projectId } = other;
    const result = await service.query(ctx, projectId, q({ metric: 'sdk.active_users' }));
    expect(result.meta.emptyReason).toBe('no_sdk');
  });

  it('computes realtime numbers for the last minutes and hours', async () => {
    const { ctx, projectId } = main;
    const live = await service.realtime(ctx, projectId, 'LIVE');
    expect(live.activeNow).toBe(1);
    expect(live.last24h.activeUsers.points).toHaveLength(24);
    expect(live.last24h.events.total).toBe(1);
    expect(live.topEvents[0]).toEqual({ category: 'design', name: 'Shop:Open', count: 1 });
  });

  it('builds ordered funnels with medians and splits', async () => {
    const { ctx, projectId } = main;
    const funnel = await service.funnel(
      ctx,
      projectId,
      FunnelQuerySchema.parse({
        from: '2026-10-10',
        to: '2026-10-12',
        split: 'platform',
        definition: {
          steps: [
            { category: 'funnel', name: 'Tutorial:Start' },
            { category: 'funnel', name: 'Tutorial:Step1' },
            { category: 'funnel', name: 'Tutorial:Finish', label: 'Done' },
          ],
        },
      }),
    );
    const all = funnel.groups[0];
    expect(all?.steps.map((s) => s.users)).toEqual([3, 2, 1]);
    expect(all?.steps[1]?.medianSecondsFromPrevious).toBe(420);
    expect(all?.steps[2]?.label).toBe('Done');
    expect(funnel.groups.find((g) => g.key === 'Phone')?.steps.map((s) => s.users)).toEqual([
      2, 1, 0,
    ]);
    const prefix = await service.funnel(
      ctx,
      projectId,
      FunnelQuerySchema.parse({
        from: '2026-10-10',
        to: '2026-10-12',
        definition: {
          steps: [
            { category: 'session_start', name: 'Session' },
            { category: 'funnel', name: 'Tutorial:*' },
          ],
        },
      }),
    );
    expect(prefix.groups[0]?.steps.map((s) => s.users)).toEqual([3, 3]);

    // Cohorts by the day step 1 happened: two players on the 10th, one on the 11th.
    const cohorts = await service.funnel(
      ctx,
      projectId,
      FunnelQuerySchema.parse({
        from: '2026-10-10',
        to: '2026-10-12',
        split: 'start_day',
        definition: {
          steps: [
            { category: 'funnel', name: 'Tutorial:Start' },
            { category: 'funnel', name: 'Tutorial:Step1' },
          ],
        },
      }),
    );
    expect(cohorts.groups.map((g) => [g.key, g.steps.map((s) => s.users)])).toEqual([
      ['all', [3, 2]],
      ['2026-10-10', [2, 2]],
      ['2026-10-11', [1, 0]],
    ]);
    const weeks = await service.funnel(
      ctx,
      projectId,
      FunnelQuerySchema.parse({
        from: '2026-10-10',
        to: '2026-10-12',
        split: 'start_week',
        definition: {
          steps: [
            { category: 'funnel', name: 'Tutorial:Start' },
            { category: 'funnel', name: 'Tutorial:Step1' },
          ],
        },
      }),
    );
    // The 10th is a Saturday (week of the 5th); the 11th a Sunday, same week.
    expect(weeks.groups.map((g) => g.label)).toEqual(['All players', 'Week of 2026-10-05']);
  });

  it('reads new players’ first 10 minutes as a path with drop-offs', async () => {
    const { ctx, projectId } = main;
    const result = await service.firstMinutes(
      ctx,
      projectId,
      FirstMinutesQuerySchema.parse({ from: '2026-10-10', to: '2026-10-11' }),
    );
    expect(result.players).toBe(3);
    expect(result.sampled).toBe(false);
    // Each window starts at the player's first event: p1 reached Step1 by 10:05; p2's Step1 came
    // 11 minutes in (outside); p3's purchase came after 30 minutes.
    expect(result.steps).toEqual([
      { label: 'Joined', players: 3, leftHere: 0 },
      { label: 'Tutorial: Start', players: 3, leftHere: 2 },
      { label: 'Tutorial: Step1', players: 1, leftHere: 1 },
    ]);
    expect(result.tooFewEvents).toBe(true);
  });

  it('computes retention cohorts and attaches Roblox retention', async () => {
    const { ctx, projectId } = main;
    const retention = await service.retention(
      ctx,
      projectId,
      RetentionQuerySchema.parse({ from: '2026-10-10', to: '2026-10-11', days: [0, 1] }),
    );
    expect(retention.cohorts).toEqual([
      { cohortDay: '2026-10-10', size: 2, values: [1, 0.5] },
      { cohortDay: '2026-10-11', size: 1, values: [1, 0] },
    ]);
    expect(retention.average[1]).toBeCloseTo(1 / 3);
    expect(retention.roblox).toEqual({ d1: 0.3, d7: null, d30: null });
    expect(retention.meta.isDemo).toBe(true);

    const revenue = await service.retention(
      ctx,
      projectId,
      RetentionQuerySchema.parse({
        from: '2026-10-10',
        to: '2026-10-10',
        days: [0, 1],
        metric: 'revenue_per_user',
      }),
    );
    expect(revenue.cohorts[0]?.values).toEqual([50, 50]);
  });

  it('computes distributions with percentiles and integer buckets', async () => {
    const { ctx, projectId } = main;
    const sessions = await service.distribution(
      ctx,
      projectId,
      DistributionQuerySchema.parse({ metric: 'sessions', from: '2026-10-10', to: '2026-10-12' }),
    );
    expect(sessions.population).toBe(3);
    expect(sessions.buckets).toEqual([
      { min: 1, max: 1, count: 2, share: 2 / 3 },
      { min: 2, max: 2, count: 1, share: 1 / 3 },
    ]);
    expect(sessions.percentiles.p50).toBe(1);
    const level = await service.distribution(
      ctx,
      projectId,
      DistributionQuerySchema.parse({ metric: 'level', from: '2026-10-10', to: '2026-10-12' }),
    );
    // The non-numeric level is left out.
    expect(level.population).toBe(2);
    expect(level.mean).toBe(3.5);
  });

  it('groups real buyers for the price simulator without player keys', async () => {
    const { ctx, projectId } = main;
    const sim = await service.priceSim(
      ctx,
      projectId,
      PriceSimQuerySchema.parse({ from: '2026-10-10', to: '2026-10-12' }),
    );
    expect(sim.payers).toBe(2);
    expect(sim.products.map((p) => [p.name, p.price, p.buyers])).toEqual([
      ['GamePass:1', 100, 1],
      ['DevProduct:5', 25, 1],
    ]);
    expect(sim.products[0]!.groups).toEqual([
      { tier: 'light', platform: 'desktop', region: 'na', maxPaid: 100, buyers: 1 },
    ]);
    expect(sim.products[1]!.groups).toEqual([
      { tier: 'light', platform: 'mobile', region: 'europe', maxPaid: 25, buyers: 1 },
    ]);
    expect(JSON.stringify(sim)).not.toContain(p1);
  });

  it('reports product performance from purchase events', async () => {
    const { ctx, projectId } = main;
    const products = await service.products(ctx, projectId, {
      from: '2026-10-10',
      to: '2026-10-12',
    });
    expect(products.totals).toMatchObject({
      robux: 125,
      purchases: 2,
      payers: 2,
      activeUsers: 3,
      firstTimePayers: 2,
    });
    expect(products.totals.arpdau).toBeCloseTo(125 / 4);
    expect(products.products[0]).toMatchObject({
      name: 'GamePass:1',
      productType: 'gamepass',
      productId: '1',
      revenueShare: 0.8,
    });
  });

  it('never shows one studio another studio’s experience', async () => {
    const { projectId } = main;
    const intruder = other.ctx;
    expect(await code(service.query(intruder, projectId, q({ metric: 'sdk.active_users' })))).toBe(
      'not_found',
    );
    expect(await code(service.realtime(intruder, projectId, 'LIVE'))).toBe('not_found');
    expect(
      await code(
        service.retention(
          intruder,
          projectId,
          RetentionQuerySchema.parse({ from: '2026-10-10', to: '2026-10-11' }),
        ),
      ),
    ).toBe('not_found');
    expect(
      await code(service.products(intruder, projectId, { from: '2026-10-10', to: '2026-10-12' })),
    ).toBe('not_found');
    expect(await code(saved.list(intruder, projectId))).toBe('not_found');
    expect(await code(anomalies.list(intruder, projectId))).toBe('not_found');
    // Even with the org's own project id, nothing from the other studio leaks through.
    const own = await service.query(intruder, other.projectId, q({ metric: 'sdk.active_users' }));
    expect(own.series[0]?.total).toBe(0);
  });

  it('refuses segment filters until segments are available', async () => {
    const { ctx, projectId } = main;
    expect(
      await code(
        service.query(ctx, projectId, q({ metric: 'sdk.active_users', segmentId: uuidv7() })),
      ),
    ).toBe('validation_failed');
  });
});

describe('saved analyses and dashboards', () => {
  it('keeps PRIVATE items to their creator and needs analytics.save to write', async () => {
    const { ctx, projectId } = main;
    const analyst = await addMember(ctx, 'ANALYST');
    const viewer = await addMember(ctx, 'VIEWER');
    const mine = await saved.create(analyst, projectId, {
      kind: 'QUERY',
      name: 'My DAU',
      definition: q({ metric: 'sdk.active_users' }),
      visibility: 'PRIVATE',
    });
    expect(mine.createdByName).toBe('ANALYST');
    const shared = await saved.create(analyst, projectId, {
      kind: 'FUNNEL',
      name: 'Tutorial',
      definition: FunnelQuerySchema.parse({
        from: '2026-10-10',
        to: '2026-10-12',
        definition: {
          steps: [
            { category: 'funnel', name: 'Tutorial:Start' },
            { category: 'funnel', name: 'Tutorial:Finish' },
          ],
        },
      }).definition,
      visibility: 'STUDIO',
    });
    expect((await saved.list(analyst, projectId)).map((s) => s.id)).toEqual(
      expect.arrayContaining([mine.id, shared.id]),
    );
    const ownerView = (await saved.list(ctx, projectId)).map((s) => s.id);
    expect(ownerView).toContain(shared.id);
    expect(ownerView).not.toContain(mine.id);
    expect(
      await code(
        saved.update(ctx, projectId, mine.id, {
          kind: 'QUERY',
          name: 'Taken',
          definition: q({ metric: 'sdk.active_users' }),
          visibility: 'STUDIO',
        }),
      ),
    ).toBe('not_found');
    expect(await code(saved.remove(viewer, projectId, shared.id))).toBe('forbidden');
    await saved.remove(analyst, projectId, mine.id);
    expect((await saved.list(analyst, projectId)).map((s) => s.id)).not.toContain(mine.id);
  });

  it('reports created, receiving and active states for saved funnels', async () => {
    const { ctx, projectId } = await workspace();
    const orgId = ctx.org.id;
    const funnel = (a: string, b: string) => ({
      steps: [
        { category: 'funnel' as const, name: a },
        { category: 'funnel' as const, name: b },
      ],
      windowHours: 24,
      ordered: true,
    });
    const make = (name: string, a: string, b: string) =>
      saved.create(ctx, projectId, {
        kind: 'FUNNEL',
        name,
        definition: funnel(a, b),
        visibility: 'STUDIO',
      });
    const created = await make('Nothing yet', 'Quest:Start', 'Quest:Done');
    const receiving = await make('Some', 'Shop:Open', 'Shop:Buy');
    const active = await make('Busy', 'Obby:Start', 'Obby:*');
    const recent = new Date(Date.now() - 60 * 60_000);
    const live = (name: string, n: number) =>
      Array.from({ length: n }, () => ({
        id: uuidv7(),
        orgId,
        projectId,
        environment: 'LIVE' as const,
        eventKey: randomUUID(),
        category: 'funnel',
        name,
        playerKey: key(),
        occurredAt: recent,
      }));
    await withTenant(db, orgId, (tx) =>
      tx.analyticsEvent.createMany({
        data: [
          ...live('Shop:Open', 3),
          ...live('Obby:Start', 60),
          ...live('Obby:End', 2),
          // TEST traffic and events older than a week never count.
          ...live('Quest:Start', 5).map((e) => ({ ...e, environment: 'TEST' as const })),
          ...live('Quest:Done', 5).map((e) => ({
            ...e,
            occurredAt: new Date(Date.now() - 9 * 86_400_000),
          })),
        ],
      }),
    );
    const states = new Map(
      (await saved.funnelStatuses(ctx, projectId)).map((s) => [s.analysisId, s]),
    );
    expect(states.get(created.id)).toMatchObject({
      state: 'created',
      stepEvents: [0, 0],
      lastEventAt: null,
    });
    expect(states.get(receiving.id)).toMatchObject({ state: 'receiving', stepEvents: [3, 0] });
    expect(states.get(active.id)).toMatchObject({ state: 'active', stepEvents: [50, 50] });
    expect(states.get(active.id)?.lastEventAt).toBe(recent.toISOString());
    // Another studio never sees these funnels.
    expect(await code(saved.funnelStatuses(other.ctx, projectId))).toBe('not_found');
  });

  it('lists read-only built-in dashboards next to custom ones', async () => {
    const { ctx, projectId } = main;
    const created = await dashboards.create(ctx, projectId, {
      name: 'Launch week',
      visibility: 'STUDIO',
      widgets: [
        {
          id: 'w1',
          title: 'Active',
          chart: 'line',
          query: q({ metric: 'sdk.active_users' }),
          x: 0,
          y: 0,
          w: 6,
          h: 3,
        },
      ],
    });
    const list = await dashboards.list(ctx, projectId);
    expect(list.filter((d) => d.predefined).map((d) => d.name)).toEqual([
      'Overview',
      'Engagement',
      'Monetization',
      'Health',
    ]);
    expect(list.find((d) => d.id === created.id)?.widgets[0]?.query.metric).toBe(
      'sdk.active_users',
    );
    const overview = await dashboards.get(ctx, projectId, PREDEFINED_DASHBOARD_IDS.overview);
    expect(overview.widgets[0]?.query.to).toBe('2026-10-20');
    expect(
      await code(
        dashboards.update(ctx, projectId, PREDEFINED_DASHBOARD_IDS.overview, {
          name: 'Mine',
          widgets: [],
          visibility: 'STUDIO',
        }),
      ),
    ).toBe('conflict');
    const renamed = await dashboards.update(ctx, projectId, created.id, {
      name: 'Launch',
      widgets: [],
      visibility: 'PRIVATE',
    });
    expect(renamed.name).toBe('Launch');
    expect(await code(dashboards.get(other.ctx, projectId, created.id))).toBe('not_found');
    await dashboards.remove(ctx, projectId, created.id);
    expect(await code(dashboards.get(ctx, projectId, created.id))).toBe('not_found');
  });
});

describe('anomaly detection', () => {
  it('finds a spike in daily Roblox users and keeps the member’s status', async () => {
    const { ctx, projectId } = main;
    expect(await anomalies.detect(ctx.org.id, projectId)).toBeGreaterThanOrEqual(1);
    const [spike] = (await anomalies.list(ctx, projectId)).filter(
      (a) => a.metric === 'DailyActiveUsers',
    );
    expect(spike).toMatchObject({
      source: 'roblox',
      day: '2026-10-19',
      value: 400,
      direction: 'up',
      impact: 'good',
      status: 'OPEN',
      label: 'Daily active users',
    });
    await anomalies.update(ctx, projectId, spike!.id, { status: 'ACKNOWLEDGED' });
    await anomalies.detect(ctx.org.id, projectId);
    const again = (await anomalies.list(ctx, projectId)).find((a) => a.id === spike!.id);
    expect(again?.status).toBe('ACKNOWLEDGED');
    expect(
      await code(anomalies.update(other.ctx, projectId, spike!.id, { status: 'RESOLVED' })),
    ).toBe('not_found');
  });

  it('queues detection only for experiences with data', async () => {
    const queued: string[] = [];
    await anomalies.detectDue((_orgId, projectId) => {
      queued.push(projectId);
      return Promise.resolve();
    });
    expect(queued).toContain(main.projectId);
    expect(queued).not.toContain(other.projectId);
  });
});

describe('peak player decline', () => {
  it('raises one decline when a week of peak players is 20% below the week before', async () => {
    const { ctx, projectId } = other;
    await withTenant(db, ctx.org.id, (tx) =>
      tx.metricObservation.createMany({
        data: Array.from({ length: 15 }, (_, i) => {
          const d = addDays('2026-10-06', i);
          return {
            id: uuidv7(),
            orgId: ctx.org.id,
            projectId,
            metric: 'PeakConcurrentPlayers',
            granularity: 'OneDay',
            breakdown: '',
            bucketTime: new Date(`${d}T00:00:00Z`),
            value: i < 7 ? 200 : 120,
            // The newest day is Roblox's estimate: never part of the verdict.
            status: d === '2026-10-20' ? 'Projected' : 'Valid',
            isMock: true,
            fetchedAt: NOW,
          };
        }),
      }),
    );
    await anomalies.detect(ctx.org.id, projectId);
    await anomalies.detect(ctx.org.id, projectId);
    const declines = (await anomalies.list(ctx, projectId)).filter(
      (a) => a.metric === 'PeakConcurrentPlayers',
    );
    expect(declines).toHaveLength(1);
    expect(declines[0]).toMatchObject({
      kind: 'decline',
      day: '2026-10-19',
      value: 120,
      expected: 200,
      direction: 'down',
      impact: 'bad',
    });

    // The next morning the decline is still on, but it was already raised: no second alert.
    await withTenant(db, ctx.org.id, (tx) =>
      tx.metricObservation.updateMany({
        where: {
          orgId: ctx.org.id,
          projectId,
          metric: 'PeakConcurrentPlayers',
          status: 'Projected',
        },
        data: { status: 'Valid' },
      }),
    );
    const tomorrow = new AnomaliesService(db, orgs, {
      clock: () => new Date(NOW.getTime() + 86_400_000),
    });
    await tomorrow.detect(ctx.org.id, projectId);
    expect(
      (await anomalies.list(ctx, projectId)).filter((a) => a.metric === 'PeakConcurrentPlayers'),
    ).toHaveLength(1);
  });
});
