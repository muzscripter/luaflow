import type {
  AnalyticsQuery,
  AudienceShareDto,
  QueryResultDto,
  TimingConfidence,
  UpdateTimingDto,
} from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { DAY_MS, HOUR_MS, MAX_HOURLY_DAYS, addDays, dayString } from './time.js';

/** Reads one metric the way a person's Explore query does (same policy and tenant checks). */
export interface TimingQuery {
  query(ctx: MembershipContext, projectId: string, q: AnalyticsQuery): Promise<QueryResultDto>;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Hours between going live and the busiest hour: players arrive to it, the team is still around. */
const LEAD_HOURS = 2;
/** The suggested moment is at least this far out, so there is time for a lead-up event. */
const MIN_NOTICE_MS = 2 * DAY_MS;
/** Below this many players in the busiest hour the hourly shape is mostly noise. */
const MIN_PEAK = 5;
const MIN_DAYS = 7;
/** A country is the "main" audience only above this share of player-days. */
const MAIN_SHARE = 0.25;

/**
 * One clock per country for the local label. Large countries span several zones; the zone named
 * is the most populous one and the label says which it is.
 */
const COUNTRY_ZONES: Record<string, { zone: string; city: string }> = {
  US: { zone: 'America/New_York', city: 'New York' },
  CA: { zone: 'America/Toronto', city: 'Toronto' },
  MX: { zone: 'America/Mexico_City', city: 'Mexico City' },
  BR: { zone: 'America/Sao_Paulo', city: 'São Paulo' },
  AR: { zone: 'America/Argentina/Buenos_Aires', city: 'Buenos Aires' },
  CL: { zone: 'America/Santiago', city: 'Santiago' },
  CO: { zone: 'America/Bogota', city: 'Bogotá' },
  PE: { zone: 'America/Lima', city: 'Lima' },
  GB: { zone: 'Europe/London', city: 'London' },
  IE: { zone: 'Europe/Dublin', city: 'Dublin' },
  FR: { zone: 'Europe/Paris', city: 'Paris' },
  DE: { zone: 'Europe/Berlin', city: 'Berlin' },
  ES: { zone: 'Europe/Madrid', city: 'Madrid' },
  IT: { zone: 'Europe/Rome', city: 'Rome' },
  NL: { zone: 'Europe/Amsterdam', city: 'Amsterdam' },
  BE: { zone: 'Europe/Brussels', city: 'Brussels' },
  PL: { zone: 'Europe/Warsaw', city: 'Warsaw' },
  SE: { zone: 'Europe/Stockholm', city: 'Stockholm' },
  NO: { zone: 'Europe/Oslo', city: 'Oslo' },
  DK: { zone: 'Europe/Copenhagen', city: 'Copenhagen' },
  FI: { zone: 'Europe/Helsinki', city: 'Helsinki' },
  PT: { zone: 'Europe/Lisbon', city: 'Lisbon' },
  TR: { zone: 'Europe/Istanbul', city: 'Istanbul' },
  RU: { zone: 'Europe/Moscow', city: 'Moscow' },
  UA: { zone: 'Europe/Kyiv', city: 'Kyiv' },
  RO: { zone: 'Europe/Bucharest', city: 'Bucharest' },
  PH: { zone: 'Asia/Manila', city: 'Manila' },
  ID: { zone: 'Asia/Jakarta', city: 'Jakarta' },
  MY: { zone: 'Asia/Kuala_Lumpur', city: 'Kuala Lumpur' },
  SG: { zone: 'Asia/Singapore', city: 'Singapore' },
  TH: { zone: 'Asia/Bangkok', city: 'Bangkok' },
  VN: { zone: 'Asia/Ho_Chi_Minh', city: 'Ho Chi Minh City' },
  IN: { zone: 'Asia/Kolkata', city: 'India' },
  JP: { zone: 'Asia/Tokyo', city: 'Tokyo' },
  KR: { zone: 'Asia/Seoul', city: 'Seoul' },
  AU: { zone: 'Australia/Sydney', city: 'Sydney' },
  NZ: { zone: 'Pacific/Auckland', city: 'Auckland' },
  SA: { zone: 'Asia/Riyadh', city: 'Riyadh' },
  AE: { zone: 'Asia/Dubai', city: 'Dubai' },
  EG: { zone: 'Africa/Cairo', city: 'Cairo' },
  ZA: { zone: 'Africa/Johannesburg', city: 'Johannesburg' },
};

const NO_AGE_NOTE =
  'Roblox analytics and the ShipLua SDK do not report player ages, so nothing here is about age.';

export interface TimingInput {
  projectId: string;
  now: Date;
  /** sdk.active_users by UTC hour, or null when the SDK sends nothing. */
  hourly: QueryResultDto | null;
  /** Roblox DailyActiveUsers by day, the weekday fallback. */
  robloxDaily: QueryResultDto | null;
  countries: QueryResultDto | null;
  platforms: QueryResultDto | null;
}

/** When this game's players are on, and the next good moment to ship. Pure; see the service. */
export function computeUpdateTiming(input: TimingInput): UpdateTimingDto {
  const notes: string[] = [];
  const hourly = shapeFromHours(input.hourly);
  let confidence: TimingConfidence = 'none';
  if (hourly) {
    confidence = hourly.days >= MIN_DAYS && hourly.peakAverage >= MIN_PEAK ? 'measured' : 'thin';
    if (confidence === 'thin') {
      notes.push(
        `Only ${hourly.days} ${hourly.days === 1 ? 'day' : 'days'} of hourly data and about ${round(hourly.peakAverage)} players in the busiest hour: treat the pattern as a hint.`,
      );
    }
  } else {
    notes.push(
      'Hours need the ShipLua SDK (Roblox analytics are daily). Without it the time of day below is a general Roblox default, not this game’s data.',
    );
  }

  let byWeekday = hourly?.byWeekday ?? null;
  let weekdays: UpdateTimingDto['sources']['weekdays'] = hourly ? 'sdk' : 'none';
  if (!byWeekday) {
    const fromRoblox = weekdaysFromDays(input.robloxDaily);
    if (fromRoblox) {
      byWeekday = fromRoblox;
      weekdays = 'roblox';
    }
  }

  const countries = shares(input.countries, countryName);
  const platforms = shares(input.platforms, (key) => key);
  if (countries.length === 0) {
    notes.push('Countries and platforms need the ShipLua SDK in the game.');
  }
  notes.push(NO_AGE_NOTE);

  const main = countries[0] && countries[0].share >= MAIN_SHARE ? countries[0] : null;
  const recommended = recommend({
    now: input.now,
    hourly,
    byWeekday,
    weekdays,
    main,
  });

  return {
    projectId: input.projectId,
    confidence,
    sources: {
      hourly: {
        source: 'sdk',
        days: hourly?.days ?? 0,
        peakAverage: hourly ? round(hourly.peakAverage) : null,
      },
      weekdays,
      audience: countries.length > 0 || platforms.length > 0 ? 'sdk' : 'none',
    },
    byHourUtc: hourly ? hourly.byHour.map(round) : null,
    byWeekday: byWeekday ? byWeekday.map(round) : null,
    heat: hourly ? hourly.heat.map((row) => row.map(round)) : null,
    peak: hourly ? { weekday: hourly.peak.weekday, hourUtc: hourly.peak.hour } : null,
    countries,
    platforms,
    recommended,
    notes,
  };
}

interface HourShape {
  days: number;
  byHour: number[];
  byWeekday: number[];
  heat: number[][];
  peak: { weekday: number; hour: number };
  peakAverage: number;
}

function shapeFromHours(result: QueryResultDto | null): HourShape | null {
  const series = result?.series[0];
  if (!result || result.meta.emptyReason || !series) return null;
  const sum = grid();
  const count = grid();
  const days = new Set<string>();
  for (const point of series.points) {
    if (point.value === null) continue;
    const at = new Date(point.t);
    const weekday = at.getUTCDay();
    const hour = at.getUTCHours();
    sum[weekday]![hour]! += point.value;
    count[weekday]![hour]! += 1;
    if (point.value > 0) days.add(point.t.slice(0, 10));
  }
  if (days.size === 0) return null;
  const heat = sum.map((row, weekday) =>
    row.map((value, hour) => avg(value, count[weekday]![hour]!)),
  );
  const byHour = Array.from({ length: 24 }, (_, hour) => {
    let total = 0;
    let samples = 0;
    for (let weekday = 0; weekday < 7; weekday += 1) {
      total += sum[weekday]![hour]!;
      samples += count[weekday]![hour]!;
    }
    return avg(total, samples);
  });
  // A weekday's players: the average hour of that day, so days with fewer samples compare fairly.
  const byWeekday = heat.map((row) => row.reduce((a, b) => a + b, 0) / 24);
  let peak = { weekday: 0, hour: 0 };
  for (let weekday = 0; weekday < 7; weekday += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      if (heat[weekday]![hour]! > heat[peak.weekday]![peak.hour]!) peak = { weekday, hour };
    }
  }
  return {
    days: days.size,
    byHour,
    byWeekday,
    heat,
    peak,
    peakAverage: heat[peak.weekday]![peak.hour]!,
  };
}

function weekdaysFromDays(result: QueryResultDto | null): number[] | null {
  const series = result?.series[0];
  if (!result || result.meta.emptyReason || !series) return null;
  const sum = new Array<number>(7).fill(0);
  const count = new Array<number>(7).fill(0);
  for (const point of series.points) {
    if (point.value === null) continue;
    const weekday = new Date(point.t).getUTCDay();
    sum[weekday]! += point.value;
    count[weekday]! += 1;
  }
  if (count.some((value) => value === 0)) return null;
  return sum.map((value, weekday) => avg(value, count[weekday]!));
}

function shares(result: QueryResultDto | null, name: (key: string) => string): AudienceShareDto[] {
  if (!result || result.meta.emptyReason) return [];
  const rows = result.series
    .map((series) => ({ key: series.key, label: series.label, total: series.total ?? 0 }))
    .filter((row) => row.total > 0);
  const all = rows.reduce((total, row) => total + row.total, 0);
  if (all === 0) return [];
  return rows
    .map((row) => ({
      key: row.key,
      label: row.key.toLowerCase() === 'other' ? 'Other' : name(row.key) || row.label,
      share: Math.round((row.total / all) * 1000) / 1000,
    }))
    .sort((a, b) => b.share - a.share);
}

function recommend(args: {
  now: Date;
  hourly: HourShape | null;
  byWeekday: number[] | null;
  weekdays: UpdateTimingDto['sources']['weekdays'];
  main: AudienceShareDto | null;
}): UpdateTimingDto['recommended'] {
  const { now, hourly, byWeekday, main } = args;
  let weekday: number;
  let hourUtc: number;
  let reason: string;
  if (hourly) {
    // Ship on the busiest day, a little before that day's busiest hour.
    const day = argmax(hourly.byWeekday);
    const peakHour = argmax(hourly.heat[day]!);
    const live = (day * 24 + peakHour - LEAD_HOURS + 168) % 168;
    weekday = Math.floor(live / 24);
    hourUtc = live % 24;
    reason = `Your busiest day is ${WEEKDAYS[day]} and its busiest hour starts ${pad(peakHour)}:00 UTC (about ${round(hourly.heat[day]![peakHour]!)} players on average over ${hourly.days} days). Going live ${LEAD_HOURS} hours earlier means the update is in place as players arrive and the team is still around to fix problems.`;
  } else if (byWeekday) {
    weekday = argmax(byWeekday);
    hourUtc = defaultHour(main);
    reason = `${WEEKDAYS[weekday]} has the most daily players (${args.weekdays === 'roblox' ? 'Roblox analytics' : 'ShipLua SDK'}, by weekday). The hour is a general default${main ? ` for players in ${main.label}` : ''}, late morning before the afternoon rush, not measured.`;
  } else {
    weekday = 6;
    hourUtc = defaultHour(main);
    reason =
      'No player data yet, so this is a general Roblox default: a Saturday, late morning in the United States, before the weekend afternoon rush. Measure your own players with the ShipLua SDK.';
  }
  const nextAt = nextOccurrence(now, weekday, hourUtc);
  return {
    weekday,
    hourUtc,
    nextAt: nextAt.toISOString(),
    localLabel: main ? localLabel(nextAt, main) : null,
    reason,
  };
}

/** Late morning for the main audience, else 15:00 UTC (11:00 in New York). */
function defaultHour(main: AudienceShareDto | null): number {
  const zone = main ? COUNTRY_ZONES[main.key.toUpperCase()] : undefined;
  if (!zone) return 15;
  const offset = zoneOffsetHours(zone.zone, new Date());
  return (((11 - offset) % 24) + 24) % 24;
}

function zoneOffsetHours(zone: string, at: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((part) => [part.type, Number(part.value)]),
  );
  const local = Date.UTC(parts.year!, parts.month! - 1, parts.day, parts.hour);
  const utc = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), at.getUTCHours());
  return Math.round((local - utc) / HOUR_MS);
}

function localLabel(at: Date, main: AudienceShareDto): string | null {
  const zone = COUNTRY_ZONES[main.key.toUpperCase()];
  if (!zone) return null;
  const text = new Intl.DateTimeFormat('en-US', {
    timeZone: zone.zone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  return `${text} for players in ${main.label} (${zone.city} time)`;
}

function nextOccurrence(now: Date, weekday: number, hourUtc: number): Date {
  const earliest = now.getTime() + MIN_NOTICE_MS;
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc),
  );
  for (let days = 0; days < 15; days += 1) {
    const candidate = new Date(start.getTime() + days * DAY_MS);
    if (candidate.getUTCDay() === weekday && candidate.getTime() >= earliest) return candidate;
  }
  return new Date(earliest);
}

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

const grid = () => Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
const avg = (total: number, samples: number) => (samples === 0 ? 0 : total / samples);
const round = (value: number) => Math.round(value * 10) / 10;
const pad = (value: number) => String(value).padStart(2, '0');
function argmax(values: number[]): number {
  let best = 0;
  for (let index = 1; index < values.length; index += 1) {
    if (values[index]! > values[best]!) best = index;
  }
  return best;
}

/**
 * Reads the game's own player hours, weekdays and audience through the query service (so the
 * caller's analytics.read permission and tenant apply), then works out a good time to ship.
 */
export class UpdateTimingService {
  private readonly clock: () => Date;

  constructor(
    private readonly analytics: TimingQuery,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async timing(ctx: MembershipContext, projectId: string): Promise<UpdateTimingDto> {
    const now = this.clock();
    const today = dayString(now);
    const base: Omit<AnalyticsQuery, 'metric' | 'from' | 'to'> = {
      granularity: 'day',
      split: 'none',
      splitLimit: 5,
      filters: [],
      compare: 'none',
      environment: 'LIVE',
    };
    const lastFull = addDays(today, -1);
    const read = (q: AnalyticsQuery) =>
      this.analytics.query(ctx, projectId, q).catch((error: unknown) => {
        // Missing data is an answer here; a permission or tenant error is not.
        if (isAppError(error, 'validation_failed')) return null;
        throw error;
      });
    const [hourly, robloxDaily, countries, platforms] = await Promise.all([
      read({
        ...base,
        metric: 'sdk.active_users',
        granularity: 'hour',
        from: addDays(today, -MAX_HOURLY_DAYS),
        to: lastFull,
      }),
      read({ ...base, metric: 'DailyActiveUsers', from: addDays(today, -28), to: lastFull }),
      read({
        ...base,
        metric: 'sdk.active_users',
        split: 'country',
        from: addDays(today, -28),
        to: lastFull,
      }),
      read({
        ...base,
        metric: 'sdk.active_users',
        split: 'platform',
        from: addDays(today, -28),
        to: lastFull,
      }),
    ]);
    return computeUpdateTiming({ projectId, now, hourly, robloxDaily, countries, platforms });
  }
}

function isAppError(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}
