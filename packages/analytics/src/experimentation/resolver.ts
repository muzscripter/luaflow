import type { ResolveResultDto } from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import { shortHash } from '../hashing.js';
import { assign, buildEligible, inRollout, orderVariants } from './assignment.js';
import { ruleActive } from './config-values.js';
import { parseDefinition } from './segments.service.js';
import { segmentMembers } from './segment-sql.js';

export const REFRESH_SECONDS = 60;

export interface ResolvePlayer {
  /** Echoed back as the result key; never stored or logged here. */
  userId: string;
  /** playerKey(salt, userId), computed by the caller from analytics_settings. */
  playerKey: string;
}

export interface ResolverConfig {
  key: string;
  version: number;
  updatedAt: Date;
  defaultValue: unknown;
  testValue: unknown;
  rules: {
    id: string;
    segmentId: string | null;
    rolloutPercent: number;
    value: unknown;
    startsAt: Date | null;
    endsAt: Date | null;
    enabled: boolean;
  }[];
}

export interface ResolverExperiment {
  key: string;
  updatedAt: Date;
  enrollmentPercent: number;
  targetBuild: string | null;
  segmentId: string | null;
  variants: { key: string; isControl: boolean; allocation: number; value: unknown }[];
}

export interface ResolverState {
  configs: ResolverConfig[];
  experiments: ResolverExperiment[];
  /** updatedAt of every segment a rule or experiment uses, so edits change the version. */
  segments: { id: string; updatedAt: Date }[];
}

/**
 * Per-player values, from already-loaded state and segment membership. Order of precedence:
 * a running experiment the player is enrolled in, then the first matching active rule (by
 * priority), then the default (the test value on TEST servers, when set).
 */
export function resolveFromState(
  state: ResolverState,
  players: readonly ResolvePlayer[],
  environment: 'LIVE' | 'TEST',
  build: string | undefined,
  members: ReadonlyMap<string, ReadonlySet<string>>,
  now: Date,
): ResolveResultDto {
  const defaults: Record<string, unknown> = {};
  for (const config of state.configs) {
    defaults[config.key] =
      environment === 'TEST' && config.testValue !== null && config.testValue !== undefined
        ? config.testValue
        : config.defaultValue;
  }
  const inSegment = (segmentId: string | null, player: string) =>
    segmentId === null || (members.get(segmentId)?.has(player) ?? false);

  const result: ResolveResultDto['players'] = {};
  for (const player of players) {
    const configs: Record<string, unknown> = { ...defaults };
    for (const config of state.configs) {
      const rule = config.rules.find(
        (r) =>
          ruleActive(r, now) &&
          inSegment(r.segmentId, player.playerKey) &&
          inRollout(config.key, player.playerKey, r.rolloutPercent),
      );
      if (rule) configs[config.key] = rule.value;
    }
    const experiments: Record<string, string> = {};
    for (const experiment of state.experiments) {
      if (!buildEligible(experiment.targetBuild, build)) continue;
      if (!inSegment(experiment.segmentId, player.playerKey)) continue;
      const variants = orderVariants(experiment.variants);
      const variantKey = assign({ ...experiment, variants }, player.playerKey);
      const variant = variants.find((v) => v.key === variantKey);
      if (!variant) continue;
      experiments[experiment.key] = variant.key;
      // Experiments win over config rules for the same key.
      configs[experiment.key] = variant.value;
    }
    result[player.userId] = { configs, experiments };
  }
  return {
    version: stateVersion(state, environment, now),
    refreshSeconds: REFRESH_SECONDS,
    defaults,
    players: result,
  };
}

/**
 * Short hash of everything that changes answers: config versions, experiment edits and status,
 * segment edits, and which rules are inside their time window right now.
 */
export function stateVersion(state: ResolverState, environment: string, now: Date): string {
  const parts = [
    environment,
    ...state.configs.map(
      (c) =>
        `c:${c.key}:${c.version}:${c.updatedAt.toISOString()}:${c.rules
          .filter((r) => ruleActive(r, now))
          .map((r) => r.id)
          .join(',')}`,
    ),
    ...state.experiments.map((e) => `e:${e.key}:${e.updatedAt.toISOString()}`),
    ...state.segments.map((s) => `s:${s.id}:${s.updatedAt.toISOString()}`),
  ].sort();
  return shortHash(parts.join('\n'));
}

/**
 * What the shipLua SDK on a game server gets from POST /v1/ingest/resolve. The ingest
 * controller authenticates the key (which fixes org, experience and environment) and hashes
 * user ids with the experience salt before calling this. shipLua runs these experiments itself;
 * Roblox's own Experiments/Configs are not read here (a later sync would merge them upstream).
 */
export class RemoteConfigResolver {
  constructor(
    private readonly db: DatabaseClient,
    private readonly options: { clock?: () => Date } = {},
  ) {}

  async resolve(
    orgId: string,
    projectId: string,
    environment: 'LIVE' | 'TEST',
    players: readonly ResolvePlayer[],
    build?: string,
  ): Promise<ResolveResultDto> {
    const now = this.options.clock?.() ?? new Date();
    return withTenant(this.db, orgId, async (tx) => {
      const [configs, experiments] = await Promise.all([
        tx.remoteConfig.findMany({
          where: { orgId, projectId, status: 'ACTIVE' },
          include: { rules: { orderBy: { priority: 'asc' } } },
          orderBy: { key: 'asc' },
        }),
        tx.experiment.findMany({
          // Past its planned end, a running test stops enrolling and serving variants even
          // before someone stops it (results then still count only exposures logged so far).
          where: {
            orgId,
            projectId,
            status: 'RUNNING',
            OR: [{ plannedEndAt: null }, { plannedEndAt: { gt: now } }],
          },
          include: { variants: true },
          orderBy: { key: 'asc' },
        }),
      ]);
      const segmentIds = new Set<string>();
      for (const c of configs) {
        for (const r of c.rules) if (r.segmentId && ruleActive(r, now)) segmentIds.add(r.segmentId);
      }
      for (const e of experiments) if (e.segmentId) segmentIds.add(e.segmentId);
      const segments = segmentIds.size
        ? await tx.segment.findMany({
            where: { orgId, projectId, id: { in: [...segmentIds] } },
            select: { id: true, definition: true, updatedAt: true },
          })
        : [];
      const keys = players.map((p) => p.playerKey);
      const members = new Map<string, Set<string>>();
      for (const segment of segments) {
        members.set(
          segment.id,
          await segmentMembers(
            tx,
            orgId,
            projectId,
            parseDefinition(segment.definition),
            keys,
            now,
          ),
        );
      }
      return resolveFromState(
        {
          configs: configs.map((c) => ({
            key: c.key,
            version: c.version,
            updatedAt: c.updatedAt,
            defaultValue: c.defaultValue,
            testValue: c.testValue,
            rules: c.rules,
          })),
          experiments: experiments.map((e) => ({
            key: e.key,
            updatedAt: e.updatedAt,
            enrollmentPercent: e.enrollmentPercent,
            targetBuild: e.targetBuild,
            segmentId: e.segmentId,
            variants: e.variants,
          })),
          segments: segments.map((s) => ({ id: s.id, updatedAt: s.updatedAt })),
        },
        players,
        environment,
        build,
        members,
        now,
      );
    });
  }
}
