import { randomBytes, randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import {
  AppError,
  SaveExperimentRequestSchema,
  SaveRemoteConfigRequestSchema,
  SegmentDefinitionSchema,
  type SegmentDefinition,
} from '@luaflow/contracts';
import { createPrismaClient, withTenant, type Prisma } from '@luaflow/db';
import { OrgsService, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { bucketOf } from '../hashing.js';
import { assign } from './assignment.js';
import { ExperimentsService } from './experiments.service.js';
import { RemoteConfigsService } from './remote-configs.service.js';
import { RemoteConfigResolver } from './resolver.js';
import { refreshStaleSegmentSizes } from './segment-size.js';
import { segmentMembers } from './segment-sql.js';
import { SegmentsService } from './segments.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for integration tests');
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const request = { ipAddress: '198.51.100.7', userAgent: 'vitest', requestId: 'experimentation' };

const NOW = new Date();
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const clock = () => NOW;

const segments = new SegmentsService(db, orgs, audit, { clock });
// Plan limits are covered in plan-limits e2e; here every test may be added.
const openGate = { assertCanAdd: () => Promise.resolve() };
const experiments = new ExperimentsService(db, orgs, audit, openGate, { clock });
const configs = new RemoteConfigsService(db, orgs, audit, { clock });
const resolver = new RemoteConfigResolver(db, { clock });

afterAll(async () => {
  await db.$disconnect();
});

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );

async function user(name = 'Owner') {
  return db.user.create({
    data: { id: uuidv7(), email: `x-${randomUUID()}@example.com`, displayName: name },
  });
}

async function workspace() {
  const owner = await user();
  const created = await orgs.createOrg(
    owner,
    { name: 'Experiments', slug: `x-${randomUUID().slice(0, 12)}` },
    request,
  );
  const orgId = created.org.id;
  const ctx = await orgs.getMembershipContext(orgId, owner.id);
  const projectId = uuidv7();
  await withTenant(db, orgId, (tx) =>
    tx.project.create({ data: { id: projectId, orgId, name: 'Pet Sim', createdById: owner.id } }),
  );
  const member = async (role: 'ANALYST' | 'VIEWER' | 'DEVELOPER'): Promise<MembershipContext> => {
    const u = await user(role);
    await db.membership.create({ data: { id: uuidv7(), orgId, userId: u.id, role } });
    return orgs.getMembershipContext(orgId, u.id);
  };
  return { ctx, orgId, projectId, member };
}

interface PlayerSeed {
  key: string;
  sessions?: number;
  robux?: number;
  country?: string | null;
  platform?: string | null;
  attributes?: Prisma.InputJsonObject | null;
  firstSeen?: number;
  lastSeen?: number;
}

async function seedPlayers(orgId: string, projectId: string, players: PlayerSeed[]) {
  await withTenant(db, orgId, (tx) =>
    tx.analyticsPlayer.createMany({
      data: players.map((p) => ({
        orgId,
        projectId,
        playerKey: p.key,
        firstSeenAt: daysAgo(p.firstSeen ?? 30),
        lastSeenAt: daysAgo(p.lastSeen ?? 1),
        sessions: p.sessions ?? 1,
        robuxSpent: p.robux ?? 0,
        purchases: p.robux ? 1 : 0,
        country: p.country ?? null,
        platform: p.platform ?? null,
        ...(p.attributes ? { attributes: p.attributes } : {}),
      })),
    }),
  );
}

async function seedEvents(
  orgId: string,
  projectId: string,
  events: {
    player: string;
    category: string;
    name: string;
    at: Date;
    environment?: 'LIVE' | 'TEST';
  }[],
) {
  await withTenant(db, orgId, (tx) =>
    tx.analyticsEvent.createMany({
      data: events.map((e) => ({
        id: uuidv7(),
        orgId,
        projectId,
        environment: e.environment ?? 'LIVE',
        eventKey: randomUUID(),
        category: e.category,
        name: e.name,
        playerKey: e.player,
        occurredAt: e.at,
      })),
    }),
  );
}

const pk = () => randomBytes(16).toString('hex');
const def = (d: unknown): SegmentDefinition => SegmentDefinitionSchema.parse(d);

function experimentInput(over: Record<string, unknown> = {}) {
  return SaveExperimentRequestSchema.parse({
    key: 'tutorial_length',
    name: 'Shorter tutorial',
    primaryMetric: 'd1_retention',
    guardrailMetrics: ['error_rate'],
    plannedMde: 0.1,
    variants: [
      { key: 'control', name: 'Control', isControl: true, allocation: 50, value: 10 },
      { key: 'short', name: 'Short', isControl: false, allocation: 50, value: 5 },
    ],
    ...over,
  });
}

describe('segments', () => {
  it('estimates sizes from player totals and LIVE events', async () => {
    const { ctx, orgId, projectId } = await workspace();
    const [a, b, c] = [pk(), pk(), pk()];
    await seedPlayers(orgId, projectId, [
      { key: a, sessions: 10, robux: 100, country: 'US', attributes: { level: 12 }, lastSeen: 2 },
      { key: b, sessions: 1, country: 'GB', attributes: { level: 'abc' }, lastSeen: 40 },
      { key: c, sessions: 5, country: 'US', lastSeen: 1, firstSeen: 3 },
    ]);
    await seedEvents(orgId, projectId, [
      { player: a, category: 'design', name: 'Quest:Complete:Q1', at: daysAgo(1) },
      { player: a, category: 'design', name: 'Quest:Complete:Q2', at: daysAgo(4) },
      { player: c, category: 'design', name: 'Quest:Start', at: daysAgo(2) },
      { player: b, category: 'design', name: 'Quest:Complete:Q1', at: daysAgo(60) },
      // TEST-server events never count.
      {
        player: c,
        category: 'design',
        name: 'Quest:Complete:Q1',
        at: daysAgo(1),
        environment: 'TEST',
      },
      // "_" is literal in a prefix, not a LIKE wildcard.
      { player: c, category: 'design', name: 'QuestXComplete:Q1', at: daysAgo(1) },
    ]);

    const estimate = (d: unknown) => segments.estimate(ctx, projectId, def(d));
    const cond = (field: string, operator: string, value: unknown) => ({
      type: 'group',
      op: 'and',
      conditions: [{ type: 'condition', field, operator, value }],
    });

    const usBusy = await estimate({
      type: 'group',
      op: 'and',
      conditions: [
        { type: 'condition', field: 'sessions', operator: 'gte', value: 5 },
        { type: 'condition', field: 'country', operator: 'eq', value: 'us' },
      ],
    });
    expect(usBusy).toMatchObject({ size: 2, activePlayers: 2, share: 1 });
    expect((await estimate(cond('is_payer', 'eq', true))).size).toBe(1);
    expect((await estimate(cond('is_payer', 'eq', false))).size).toBe(2);
    expect((await estimate(cond('level', 'gt', 10))).size).toBe(1);
    expect((await estimate(cond('country', 'not_in', ['US']))).size).toBe(1);
    expect((await estimate(cond('last_seen_days_ago', 'gte', 30))).size).toBe(1);
    expect((await estimate(cond('first_seen_days_ago', 'lt', 7))).size).toBe(1);

    const quests = (operator: string, minCount: number) =>
      def({
        type: 'group',
        op: 'and',
        conditions: [
          { type: 'event', category: 'design', name: 'Quest:Complete:*', operator, minCount },
        ],
      });
    expect((await segments.estimate(ctx, projectId, quests('did', 2))).size).toBe(1);
    expect((await segments.estimate(ctx, projectId, quests('did', 1))).size).toBe(1);
    expect((await segments.estimate(ctx, projectId, quests('did_not', 1))).size).toBe(2);
    const either = await estimate({
      type: 'group',
      op: 'or',
      conditions: [
        { type: 'condition', field: 'country', operator: 'eq', value: 'GB' },
        { type: 'event', category: 'design', name: 'Quest:Start', operator: 'did' },
      ],
    });
    expect(either.size).toBe(2);
    expect(either.share).toBeCloseTo(0.5, 6);

    const members = await withTenant(db, orgId, (tx) =>
      segmentMembers(tx, orgId, projectId, quests('did_not', 1), [a, b, c, pk()], NOW),
    );
    expect([...members].sort()).toEqual([b, c].sort());
  });

  it('saves, snapshots, counts usage and archives', async () => {
    const { ctx, orgId, projectId, member } = await workspace();
    await seedPlayers(orgId, projectId, [{ key: pk(), robux: 50 }, { key: pk() }]);
    const payers = def({
      type: 'group',
      op: 'and',
      conditions: [{ type: 'condition', field: 'is_payer', operator: 'eq', value: true }],
    });
    const viewer = await member('VIEWER');
    expect(
      await code(
        segments.create(
          viewer,
          projectId,
          { name: 'P', description: null, definition: payers },
          request,
        ),
      ),
    ).toBe('forbidden');
    const segment = await segments.create(
      ctx,
      projectId,
      { name: 'Payers', description: 'Spent Robux', definition: payers },
      request,
    );
    const snap = await segments.snapshot(ctx, projectId, segment.id, request);
    expect(snap.size).toBe(1);
    const got = await segments.get(ctx, projectId, segment.id);
    expect(got.lastSize).toBe(1);
    expect(await segments.listSnapshots(ctx, projectId, segment.id)).toHaveLength(1);

    await experiments.create(ctx, projectId, experimentInput({ segmentId: segment.id }), request);
    expect((await segments.get(ctx, projectId, segment.id)).usedBy).toEqual({
      experiments: 1,
      configRules: 0,
    });
    const renamed = await segments.update(
      ctx,
      projectId,
      segment.id,
      { name: 'Big payers', description: null, definition: payers },
      request,
    );
    expect(renamed.name).toBe('Big payers');
    const archived = await segments.archive(ctx, projectId, segment.id, request);
    expect(archived.status).toBe('ARCHIVED');
    expect((await segments.list(ctx, projectId)).map((s) => s.id)).not.toContain(segment.id);
    // An archived segment cannot be picked for new targeting.
    expect(
      await code(
        experiments.create(
          ctx,
          projectId,
          experimentInput({ key: 'other_key', segmentId: segment.id }),
          request,
        ),
      ),
    ).toBe('validation_failed');
    const rows = await withTenant(db, orgId, (tx) =>
      tx.auditLog.findMany({ where: { orgId, targetId: segment.id }, select: { action: true } }),
    );
    expect(rows.map((r) => r.action).sort()).toEqual(
      ['segment.archived', 'segment.created', 'segment.snapshot_taken', 'segment.updated'].sort(),
    );
  });
});

describe('segment sizes', () => {
  it('caches member counts, clears them on edit and recounts stale ones in the sweep', async () => {
    const { ctx, orgId, projectId, member } = await workspace();
    const [a, b] = [pk(), pk()];
    await seedPlayers(orgId, projectId, [
      { key: a, robux: 50 },
      { key: b, lastSeen: 45 },
      { key: pk() },
    ]);
    await seedEvents(orgId, projectId, [
      { player: a, category: 'funnel', name: 'Tutorial:Start', at: daysAgo(2) },
      { player: b, category: 'funnel', name: 'Tutorial:Start', at: daysAgo(3) },
      { player: b, category: 'funnel', name: 'Tutorial:Complete', at: daysAgo(3) },
    ]);
    const dropped = def({
      type: 'group',
      op: 'and',
      conditions: [
        { type: 'event', category: 'funnel', name: 'Tutorial:Start', operator: 'did' },
        { type: 'event', category: 'funnel', name: 'Tutorial:Complete', operator: 'did_not' },
      ],
    });
    const segment = await segments.create(
      ctx,
      projectId,
      { name: 'Dropped', description: null, definition: dropped },
      request,
    );
    // A viewer can read sizes; the first read counts and stores without moving updatedAt.
    const viewer = await member('VIEWER');
    const first = await segments.size(viewer, projectId, segment.id);
    expect(first).toMatchObject({ size: 1, activePlayers: 2, share: 0.5, cached: false });
    const stored = await segments.get(ctx, projectId, segment.id);
    expect(stored).toMatchObject({ lastSize: 1, lastActivePlayers: 2 });
    expect(stored.updatedAt).toBe(segment.updatedAt);
    expect(await segments.size(ctx, projectId, segment.id)).toMatchObject({
      size: 1,
      share: 0.5,
      cached: true,
    });
    expect((await segments.size(ctx, projectId, segment.id, { refresh: true })).cached).toBe(false);

    // Editing the definition clears the cache; the sweep counts it again.
    const payers = def({
      type: 'group',
      op: 'and',
      conditions: [{ type: 'condition', field: 'is_payer', operator: 'eq', value: false }],
    });
    await segments.update(
      ctx,
      projectId,
      segment.id,
      { name: 'Free players', description: null, definition: payers },
      request,
    );
    expect((await segments.get(ctx, projectId, segment.id)).lastSize).toBeNull();
    expect(await refreshStaleSegmentSizes(db, orgId, NOW)).toBe(1);
    expect((await segments.get(ctx, projectId, segment.id)).lastSize).toBe(2);
    // Fresh counts are left alone until the TTL passes.
    expect(await refreshStaleSegmentSizes(db, orgId, NOW)).toBe(0);
    expect(await refreshStaleSegmentSizes(db, orgId, new Date(NOW.getTime() + 16 * 60_000))).toBe(
      1,
    );

    // Other studios cannot read the size.
    const other = await workspace();
    expect(await code(segments.size(other.ctx, projectId, segment.id))).toBe('not_found');
    expect(await code(segments.size(other.ctx, other.projectId, segment.id))).toBe('not_found');
  });
});

describe('experiments', () => {
  it('follows the state machine and audits every transition', async () => {
    const { ctx, orgId, projectId, member } = await workspace();
    const analyst = await member('ANALYST');
    const created = await experiments.create(analyst, projectId, experimentInput(), request);
    expect(created.status).toBe('DRAFT');
    expect(created.variants.map((v) => v.key)).toEqual(['control', 'short']);
    expect(await code(experiments.create(ctx, projectId, experimentInput(), request))).toBe(
      'conflict',
    );

    const edited = await experiments.update(
      analyst,
      projectId,
      created.id,
      experimentInput({ name: 'Short tutorial v2', enrollmentPercent: 50 }),
      request,
    );
    expect(edited).toMatchObject({ name: 'Short tutorial v2', enrollmentPercent: 50 });

    // Analysts draft; launching needs experiment.launch.
    const move = (
      c: MembershipContext,
      action: 'schedule' | 'start' | 'stop' | 'cancel' | 'archive',
    ) => experiments.transition(c, projectId, created.id, { action }, request);
    expect(await code(move(analyst, 'start'))).toBe('forbidden');
    expect(await code(move(ctx, 'stop'))).toBe('conflict');
    expect(await code(move(ctx, 'archive'))).toBe('conflict');
    expect(await code(move(ctx, 'schedule'))).toBe('validation_failed'); // no planned start

    const running = await move(ctx, 'start');
    expect(running.status).toBe('RUNNING');
    expect(running.startedAt).toBe(NOW.toISOString());
    expect(running.approvedBy).toBe('Owner');
    expect(
      await code(experiments.update(ctx, projectId, created.id, experimentInput(), request)),
    ).toBe('conflict');
    expect(await code(move(ctx, 'start'))).toBe('conflict');
    expect(await code(move(ctx, 'schedule'))).toBe('conflict');
    expect(
      await code(
        experiments.decide(
          ctx,
          projectId,
          created.id,
          { decision: 'KEEP_CONTROL', variantKey: null, note: null },
          request,
        ),
      ),
    ).toBe('conflict');

    const stopped = await move(ctx, 'stop');
    expect(stopped).toMatchObject({ status: 'COMPLETED', endedAt: NOW.toISOString() });
    expect(
      await code(
        experiments.decide(
          ctx,
          projectId,
          created.id,
          { decision: 'SHIP_VARIANT', variantKey: 'control', note: null },
          request,
        ),
      ),
    ).toBe('validation_failed');
    const decided = await experiments.decide(
      ctx,
      projectId,
      created.id,
      { decision: 'SHIP_VARIANT', variantKey: 'short', note: 'Retention up' },
      request,
    );
    expect(decided).toMatchObject({ decision: 'SHIP_VARIANT', decisionVariant: 'short' });
    expect(await code(move(ctx, 'cancel'))).toBe('conflict');
    expect((await move(ctx, 'archive')).status).toBe('ARCHIVED');

    const scheduled = await experiments.create(
      ctx,
      projectId,
      experimentInput({
        key: 'shop_layout',
        plannedStartAt: new Date(NOW.getTime() + DAY).toISOString(),
      }),
      request,
    );
    const s = await experiments.transition(
      ctx,
      projectId,
      scheduled.id,
      { action: 'schedule' },
      request,
    );
    expect(s.status).toBe('SCHEDULED');
    expect(
      (
        await experiments.transition(
          ctx,
          projectId,
          scheduled.id,
          { action: 'cancel', note: 'Not now' },
          request,
        )
      ).status,
    ).toBe('CANCELED');

    expect((await experiments.list(ctx, projectId, { status: 'ALL', q: 'V2' })).length).toBe(1);
    expect(
      (await experiments.list(ctx, projectId, { status: 'CANCELED' })).map((e) => e.id),
    ).toEqual([scheduled.id]);

    const actions = await withTenant(db, orgId, (tx) =>
      tx.auditLog.findMany({
        where: { orgId, targetType: 'experiment', targetId: created.id },
        orderBy: { createdAt: 'asc' },
        select: { action: true },
      }),
    );
    expect(actions.map((a) => a.action)).toEqual([
      'experiment.created',
      'experiment.updated',
      'experiment.started',
      'experiment.stopped',
      'experiment.decided',
      'experiment.archived',
    ]);
  });

  it('checks variant values against a remote config with the same key', async () => {
    const { ctx, projectId } = await workspace();
    await configs.create(
      ctx,
      projectId,
      SaveRemoteConfigRequestSchema.parse({
        key: 'tutorial_length',
        valueType: 'NUMBER',
        defaultValue: 10,
        constraints: { min: 1, max: 20 },
      }),
      request,
    );
    const bad = experimentInput({
      variants: [
        { key: 'control', name: 'Control', isControl: true, allocation: 50, value: 10 },
        { key: 'long', name: 'Long', isControl: false, allocation: 50, value: 99 },
      ],
    });
    expect(await code(experiments.create(ctx, projectId, bad, request))).toBe('validation_failed');
  });

  it('computes results from exposures and player days', async () => {
    const { ctx, orgId, projectId } = await workspace();
    const exp = await experiments.create(ctx, projectId, experimentInput(), request);
    await experiments.transition(ctx, projectId, exp.id, { action: 'start' }, request);
    const exposedAt = daysAgo(10);
    const d0 = new Date(exposedAt.toISOString().slice(0, 10) + 'T00:00:00Z');
    const players: { key: string; variant: string; returned: boolean; at: Date }[] = [];
    for (let i = 0; i < 120; i++) {
      players.push({ key: pk(), variant: 'control', returned: i < 30, at: exposedAt });
      players.push({ key: pk(), variant: 'short', returned: i < 60, at: exposedAt });
    }
    // Exposed today: counted as exposed but not yet in D1.
    for (let i = 0; i < 5; i++)
      players.push({ key: pk(), variant: 'control', returned: false, at: NOW });
    await withTenant(db, orgId, async (tx) => {
      await tx.experimentExposure.createMany({
        data: players.map((p) => ({
          orgId,
          projectId,
          experimentId: exp.id,
          playerKey: p.key,
          variantKey: p.variant,
          firstExposedAt: p.at,
        })),
      });
      await tx.analyticsPlayerDay.createMany({
        data: players
          .filter((p) => p.at === exposedAt)
          .flatMap((p) => [
            {
              orgId,
              projectId,
              day: d0,
              playerKey: p.key,
              cohortDay: d0,
              sessions: 1,
              playtimeSeconds: 300,
            },
            ...(p.returned
              ? [
                  {
                    orgId,
                    projectId,
                    day: new Date(d0.getTime() + DAY),
                    playerKey: p.key,
                    cohortDay: d0,
                    sessions: 2,
                    playtimeSeconds: 600,
                    robuxSpent: 25,
                  },
                ]
              : []),
          ]),
      });
    });
    const first = players.find((p) => p.variant === 'short');
    await seedEvents(orgId, projectId, [
      { player: first!.key, category: 'error', name: 'Script:Error', at: daysAgo(5) },
      // Before exposure: not counted.
      { player: players[0]!.key, category: 'error', name: 'Script:Error', at: daysAgo(11) },
    ]);

    const results = await experiments.results(ctx, projectId, exp.id);
    const control = results.variants.find((v) => v.key === 'control')!;
    const short = results.variants.find((v) => v.key === 'short')!;
    expect(control).toMatchObject({ exposed: 125, users: 120 });
    expect(control.primary.mean).toBeCloseTo(0.25, 9);
    expect(short.primary.mean).toBeCloseTo(0.5, 9);
    expect(short.lift).toBeCloseTo(1, 9);
    expect(short.pValue).toBeLessThan(0.001);
    expect(short.guardrails[0]).toMatchObject({ metric: 'error_rate', harmed: false });
    expect(short.guardrails[0]?.estimate.mean).toBeCloseTo(1 / 120, 9);
    expect(results.verdict).toBe('variant_better');
    expect(results.srm.mismatch).toBe(false);
    expect(results.summary).toContain('randomized');
    // Still running: a person decides at the end, so no suggestion yet.
    expect(results.suggestedDecision).toBeNull();
  });

  it('keeps AI drafts waiting until a person accepts or dismisses them', async () => {
    const { ctx, orgId, projectId } = await workspace();
    const proposal = { proposedBy: 'shipLua assistant', playbookRef: 'first-sixty-seconds' };
    const draft = await experiments.create(ctx, projectId, experimentInput(), request, proposal);
    expect(draft).toMatchObject({
      status: 'DRAFT',
      proposalPending: true,
      proposedBy: 'shipLua assistant',
      playbookRef: 'first-sixty-seconds',
    });
    expect(
      await code(experiments.transition(ctx, projectId, draft.id, { action: 'start' }, request)),
    ).toBe('conflict');
    const accepted = await experiments.acceptProposal(ctx, projectId, draft.id, request);
    expect(accepted.proposalPending).toBe(false);
    expect(accepted.proposedBy).toBe('shipLua assistant');
    expect(await code(experiments.acceptProposal(ctx, projectId, draft.id, request))).toBe(
      'conflict',
    );
    const started = await experiments.transition(
      ctx,
      projectId,
      draft.id,
      { action: 'start' },
      request,
    );
    expect(started.status).toBe('RUNNING');

    const other = await experiments.create(
      ctx,
      projectId,
      experimentInput({ key: 'starter_offer' }),
      request,
      { proposedBy: 'Claude Code', playbookRef: null },
    );
    await experiments.dismissProposal(ctx, projectId, other.id, request);
    expect(await code(experiments.get(ctx, projectId, other.id))).toBe('not_found');
    // A person's own draft is not a proposal and cannot be dismissed this way.
    const own = await experiments.create(
      ctx,
      projectId,
      experimentInput({ key: 'own_test' }),
      request,
    );
    expect(own.proposalPending).toBe(false);
    expect(await code(experiments.dismissProposal(ctx, projectId, own.id, request))).toBe(
      'conflict',
    );

    const actions = await withTenant(db, orgId, (tx) =>
      tx.auditLog.findMany({
        where: { orgId, targetId: { in: [draft.id, other.id] } },
        select: { action: true },
      }),
    );
    expect(actions.map((a) => a.action)).toEqual(
      expect.arrayContaining(['experiment.proposal_accepted', 'experiment.proposal_dismissed']),
    );
  });

  it('sizes a test from the last 28 days of player days', async () => {
    const { ctx, orgId, projectId } = await workspace();
    const empty = await experiments.plan(ctx, projectId, {
      primaryMetric: 'd1_retention',
      plannedMde: 0.1,
      variants: 2,
      enrollmentPercent: 100,
    });
    expect(empty).toMatchObject({ requiredPerVariant: null, estimatedDays: null, reach28d: 0 });

    const d0 = new Date(daysAgo(10).toISOString().slice(0, 10) + 'T00:00:00Z');
    const rows = Array.from({ length: 240 }, (_, i) => ({ key: pk(), returned: i % 4 === 0 }));
    await withTenant(db, orgId, (tx) =>
      tx.analyticsPlayerDay.createMany({
        data: rows.flatMap((p) => [
          { orgId, projectId, day: d0, playerKey: p.key, cohortDay: d0, sessions: 1 },
          ...(p.returned
            ? [
                {
                  orgId,
                  projectId,
                  day: new Date(d0.getTime() + DAY),
                  playerKey: p.key,
                  cohortDay: d0,
                  sessions: 1,
                },
              ]
            : []),
        ]),
      }),
    );
    const plan = await experiments.plan(ctx, projectId, {
      primaryMetric: 'd1_retention',
      plannedMde: 0.5,
      variants: 2,
      enrollmentPercent: 100,
    });
    expect(plan.baseline.users).toBe(240);
    expect(plan.baseline.mean).toBeCloseTo(0.25, 9);
    expect(plan.reach28d).toBe(240);
    expect(plan.requiredPerVariant).toBeGreaterThan(0);
  });
});

describe('remote configs', () => {
  it('versions every change, rolls back and validates values', async () => {
    const { ctx, orgId, projectId, member } = await workspace();
    const analyst = await member('ANALYST');
    const input = SaveRemoteConfigRequestSchema.parse({
      key: 'max_pets',
      valueType: 'NUMBER',
      defaultValue: 3,
      constraints: { min: 1, max: 10 },
      note: 'First version',
    });
    expect(await code(configs.create(analyst, projectId, input, request))).toBe('forbidden');
    expect(
      await code(configs.create(ctx, projectId, { ...input, defaultValue: 'three' }, request)),
    ).toBe('validation_failed');
    const v1 = await configs.create(ctx, projectId, input, request);
    expect(v1.version).toBe(1);
    expect(await code(configs.create(ctx, projectId, input, request))).toBe('conflict');

    const segment = await segments.create(
      ctx,
      projectId,
      {
        name: 'Payers',
        description: null,
        definition: def({
          type: 'group',
          op: 'and',
          conditions: [{ type: 'condition', field: 'is_payer', operator: 'eq', value: true }],
        }),
      },
      request,
    );
    const v2 = await configs.update(
      ctx,
      projectId,
      v1.id,
      SaveRemoteConfigRequestSchema.parse({
        ...input,
        defaultValue: 4,
        testValue: 9,
        rules: [
          { segmentId: segment.id, value: 8 },
          { value: 6, rolloutPercent: 50, enabled: false },
        ],
        note: 'Payers get more',
      }),
      request,
    );
    expect(v2.version).toBe(2);
    expect(v2.rules.map((r) => [r.priority, r.value, r.active])).toEqual([
      [0, 8, true],
      [1, 6, false],
    ]);
    expect(v2.rules[0]?.segment).toEqual({ id: segment.id, name: 'Payers' });
    expect(
      await code(configs.update(ctx, projectId, v1.id, { ...input, key: 'max_pals' }, request)),
    ).toBe('validation_failed');
    expect(
      await code(
        configs.update(
          ctx,
          projectId,
          v1.id,
          SaveRemoteConfigRequestSchema.parse({ ...input, rules: [{ value: 50 }] }),
          request,
        ),
      ),
    ).toBe('validation_failed');

    const back = await configs.rollback(ctx, projectId, v1.id, 1, request);
    expect(back).toMatchObject({ version: 3, defaultValue: 3, testValue: null, rules: [] });
    expect(await code(configs.rollback(ctx, projectId, v1.id, 9, request))).toBe('not_found');
    const versions = await configs.versions(ctx, projectId, v1.id);
    expect(versions.map((v) => [v.version, v.note, v.changedBy])).toEqual([
      [3, 'Rolled back to version 1', 'Owner'],
      [2, 'Payers get more', 'Owner'],
      [1, 'First version', 'Owner'],
    ]);

    const exp = await experiments.create(
      ctx,
      projectId,
      experimentInput({
        key: 'max_pets',
        guardrailMetrics: [],
        variants: [
          { key: 'control', name: 'Control', isControl: true, allocation: 50, value: 3 },
          { key: 'more', name: 'More', isControl: false, allocation: 50, value: 6 },
        ],
      }),
      request,
    );
    await experiments.transition(ctx, projectId, exp.id, { action: 'start' }, request);
    expect((await configs.get(ctx, projectId, v1.id)).overriddenBy).toEqual({
      id: exp.id,
      name: 'Shorter tutorial',
    });

    const archived = await configs.archive(ctx, projectId, v1.id, request);
    expect(archived.status).toBe('ARCHIVED');
    expect(await code(configs.update(ctx, projectId, v1.id, input, request))).toBe('conflict');
    const actions = await withTenant(db, orgId, (tx) =>
      tx.auditLog.findMany({
        where: { orgId, targetType: 'remote_config', targetId: v1.id },
        orderBy: { createdAt: 'asc' },
        select: { action: true },
      }),
    );
    expect(actions.map((a) => a.action)).toEqual([
      'remote_config.created',
      'remote_config.updated',
      'remote_config.rolled_back',
      'remote_config.archived',
    ]);
  });
});

describe('resolver', () => {
  it('resolves defaults, rules, segments and experiments per player', async () => {
    const { ctx, orgId, projectId } = await workspace();
    const whale = pk();
    const minnow = pk();
    await seedPlayers(orgId, projectId, [{ key: whale, robux: 500 }, { key: minnow }]);
    const segment = await segments.create(
      ctx,
      projectId,
      {
        name: 'Payers',
        description: null,
        definition: def({
          type: 'group',
          op: 'and',
          conditions: [{ type: 'condition', field: 'is_payer', operator: 'eq', value: true }],
        }),
      },
      request,
    );
    await configs.create(
      ctx,
      projectId,
      SaveRemoteConfigRequestSchema.parse({
        key: 'shop_theme',
        valueType: 'STRING',
        defaultValue: 'blue',
        testValue: 'debug',
        constraints: { options: ['blue', 'gold', 'debug'] },
        rules: [{ segmentId: segment.id, value: 'gold' }],
      }),
      request,
    );
    const exp = await experiments.create(
      ctx,
      projectId,
      experimentInput({ key: 'spawn_rate', targetBuild: '2.0', guardrailMetrics: [] }),
      request,
    );
    await experiments.transition(ctx, projectId, exp.id, { action: 'start' }, request);

    const players = [
      { userId: '101', playerKey: whale },
      { userId: '102', playerKey: minnow },
    ];
    const live = await resolver.resolve(orgId, projectId, 'LIVE', players, '2.1');
    expect(live.defaults).toEqual({ shop_theme: 'blue' });
    expect(live.players['101']?.configs.shop_theme).toBe('gold');
    expect(live.players['102']?.configs.shop_theme).toBe('blue');
    const exposure = {
      key: 'spawn_rate',
      enrollmentPercent: 100,
      variants: [
        { key: 'control', allocation: 50 },
        { key: 'short', allocation: 50 },
      ],
    };
    for (const p of players) {
      const variant = assign(exposure, p.playerKey);
      expect(live.players[p.userId]?.experiments.spawn_rate).toBe(variant);
      expect(live.players[p.userId]?.configs.spawn_rate).toBe(variant === 'short' ? 5 : 10);
    }
    expect(bucketOf('spawn_rate', whale)).toBeGreaterThanOrEqual(0);

    const oldBuild = await resolver.resolve(orgId, projectId, 'LIVE', players, '1.9');
    expect(oldBuild.players['101']?.experiments).toEqual({});
    expect(oldBuild.version).toBe(live.version);

    const test = await resolver.resolve(orgId, projectId, 'TEST', players);
    expect(test.defaults.shop_theme).toBe('debug');
    expect(test.players['102']?.configs.shop_theme).toBe('debug');
    expect(test.version).not.toBe(live.version);

    // Past its planned end, a running experiment no longer serves variants.
    await withTenant(db, orgId, (tx) =>
      tx.experiment.update({ where: { id: exp.id }, data: { plannedEndAt: daysAgo(1) } }),
    );
    const ended = await resolver.resolve(orgId, projectId, 'LIVE', players, '2.1');
    expect(ended.players['101']?.experiments).toEqual({});
    expect(ended.version).not.toBe(live.version);

    await experiments.transition(ctx, projectId, exp.id, { action: 'stop' }, request);
    const after = await resolver.resolve(orgId, projectId, 'LIVE', players, '2.1');
    expect(after.version).not.toBe(live.version);
    expect(after.players['101']?.experiments).toEqual({});
  });
});

describe('tenant isolation', () => {
  it('hides one studio’s segments, experiments and configs from another', async () => {
    const a = await workspace();
    const b = await workspace();
    const segment = await segments.create(
      a.ctx,
      a.projectId,
      {
        name: 'All',
        description: null,
        definition: def({
          type: 'group',
          op: 'and',
          conditions: [{ type: 'condition', field: 'sessions', operator: 'gte', value: 0 }],
        }),
      },
      request,
    );
    const exp = await experiments.create(a.ctx, a.projectId, experimentInput(), request);
    const config = await configs.create(
      a.ctx,
      a.projectId,
      SaveRemoteConfigRequestSchema.parse({
        key: 'max_pets',
        valueType: 'NUMBER',
        defaultValue: 3,
      }),
      request,
    );

    // B's member using A's project id, and B's project with A's object ids.
    expect(await code(segments.list(b.ctx, a.projectId))).toBe('not_found');
    expect(await code(segments.get(b.ctx, b.projectId, segment.id))).toBe('not_found');
    expect(await code(segments.get(b.ctx, a.projectId, segment.id))).toBe('not_found');
    expect(await code(experiments.get(b.ctx, a.projectId, exp.id))).toBe('not_found');
    expect(
      await code(experiments.transition(b.ctx, a.projectId, exp.id, { action: 'start' }, request)),
    ).toBe('not_found');
    expect(await code(experiments.results(b.ctx, b.projectId, exp.id))).toBe('not_found');
    expect(await code(configs.get(b.ctx, b.projectId, config.id))).toBe('not_found');
    expect(await code(configs.rollback(b.ctx, a.projectId, config.id, 1, request))).toBe(
      'not_found',
    );
    expect(
      await code(
        experiments.create(b.ctx, b.projectId, experimentInput({ segmentId: segment.id }), request),
      ),
    ).toBe('validation_failed');
    // The resolver, run for B's studio with A's experience id, sees nothing.
    const leaked = await resolver.resolve(b.orgId, a.projectId, 'LIVE', [
      { userId: '1', playerKey: pk() },
    ]);
    expect(leaked.defaults).toEqual({});
    expect((await resolver.resolve(a.orgId, a.projectId, 'LIVE', [])).defaults).toEqual({
      max_pets: 3,
    });
  });
});
