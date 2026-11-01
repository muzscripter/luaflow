import { describe, expect, it } from 'vitest';
import { LiveEvents, type LiveEvent } from './live-events.js';

const ORG = '0190a000-0000-7000-8000-000000000001';
const GAME = '0190a000-0000-7000-8000-000000000002';
const OTHER = '0190a000-0000-7000-8000-000000000003';

describe('live events', () => {
  it('sends studio-wide changes to every game listener of that studio only', () => {
    const live = new LiveEvents(() => 1_000);
    const seen: LiveEvent[] = [];
    const elsewhere: LiveEvent[] = [];
    const stop = live.subscribeWithOrg(ORG, GAME, (event) => seen.push(event));
    live.subscribeWithOrg(OTHER, GAME, (event) => elsewhere.push(event));
    live.publishOrg(ORG, { kind: 'agents' });
    live.publish(ORG, GAME, { kind: 'check' });
    expect(seen.map((event) => event.kind)).toEqual(['agents', 'check']);
    expect(elsewhere).toEqual([]);
    stop?.();
    live.publishOrg(ORG, { kind: 'agents' });
    expect(seen).toHaveLength(2);
  });

  it('delivers to the experience it was published for only', () => {
    const live = new LiveEvents(() => 1_000);
    const seen: LiveEvent[] = [];
    const other: LiveEvent[] = [];
    live.subscribe(ORG, GAME, (event) => seen.push(event));
    live.subscribe(ORG, OTHER, (event) => other.push(event));
    live.publish(ORG, GAME, { kind: 'check' });
    expect(seen).toEqual([{ kind: 'check', at: new Date(1_000).toISOString() }]);
    expect(other).toEqual([]);
  });

  it('throttles fast publishers and stops after unsubscribe', () => {
    let now = 0;
    const live = new LiveEvents(() => now);
    const seen: LiveEvent[] = [];
    const stop = live.subscribe(ORG, GAME, (event) => seen.push(event));
    live.publish(ORG, GAME, { kind: 'events' }, true);
    now = 1_000;
    live.publish(ORG, GAME, { kind: 'events' }, true);
    now = 6_000;
    live.publish(ORG, GAME, { kind: 'events' }, true);
    expect(seen).toHaveLength(2);
    stop?.();
    live.publish(ORG, GAME, { kind: 'check' });
    expect(seen).toHaveLength(2);
  });

  it('caps listeners per experience', () => {
    const live = new LiveEvents();
    const stops = Array.from({ length: 50 }, () => live.subscribe(ORG, GAME, () => undefined));
    expect(stops.every((stop) => stop !== null)).toBe(true);
    expect(live.subscribe(ORG, GAME, () => undefined)).toBeNull();
    stops[0]?.();
    expect(live.subscribe(ORG, GAME, () => undefined)).not.toBeNull();
  });
});
