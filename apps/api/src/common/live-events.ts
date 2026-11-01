import { EventEmitter } from 'node:events';

/** What changed for an experience. Only kinds and counts: no names, ids or text from games. */
export interface LiveEvent {
  kind: 'check' | 'events' | 'funnel' | 'experiment' | 'studio' | 'agents';
  at: string;
  /** A short fixed phrase written by shipLua, e.g. "3 changes applied in Studio". */
  detail?: string;
}

/** Fast publishers (SDK batches) send at most one update per experience in this window. */
const THROTTLE_MS = 5_000;
const MAX_LISTENERS_PER_EXPERIENCE = 50;

/**
 * In-process fan-out of "something changed" for open dashboards (Server-Sent Events). One API
 * instance sees its own publishes only; a dashboard on another instance still refreshes on
 * its own schedule, so this only ever makes updates sooner.
 */
export class LiveEvents {
  private readonly emitter = new EventEmitter();
  private readonly lastSent = new Map<string, number>();

  constructor(private readonly clock: () => number = Date.now) {
    this.emitter.setMaxListeners(0);
  }

  /** Stands in for the game in the key of studio-wide changes; never a real id. */
  private static readonly ORG_WIDE = '*';

  private static key(orgId: string, projectId: string): string {
    return `${orgId}:${projectId}`;
  }

  publish(orgId: string, projectId: string, event: Omit<LiveEvent, 'at'>, throttle = false): void {
    const key = LiveEvents.key(orgId, projectId);
    if (this.emitter.listenerCount(key) === 0) return;
    const now = this.clock();
    if (throttle) {
      const last = this.lastSent.get(`${key}:${event.kind}`);
      if (last !== undefined && now - last < THROTTLE_MS) return;
      this.lastSent.set(`${key}:${event.kind}`, now);
    }
    this.emitter.emit(key, { ...event, at: new Date(now).toISOString() } satisfies LiveEvent);
  }

  /**
   * Something changed for the whole studio, not one game (its Agents): every open dashboard
   * and plugin of the studio hears it.
   */
  publishOrg(orgId: string, event: Omit<LiveEvent, 'at'>): void {
    this.publish(orgId, LiveEvents.ORG_WIDE, event);
  }

  /** Listens to one game and to studio-wide changes; returns one unsubscribe for both. */
  subscribeWithOrg(
    orgId: string,
    projectId: string,
    listener: (event: LiveEvent) => void,
  ): (() => void) | null {
    const game = this.subscribe(orgId, projectId, listener);
    if (!game) return null;
    const org = this.subscribe(orgId, LiveEvents.ORG_WIDE, listener);
    if (!org) {
      game();
      return null;
    }
    return () => {
      game();
      org();
    };
  }

  /** Returns the unsubscribe function, or null when the experience has too many listeners. */
  subscribe(
    orgId: string,
    projectId: string,
    listener: (event: LiveEvent) => void,
  ): (() => void) | null {
    const key = LiveEvents.key(orgId, projectId);
    if (this.emitter.listenerCount(key) >= MAX_LISTENERS_PER_EXPERIENCE) return null;
    this.emitter.on(key, listener);
    return () => {
      this.emitter.off(key, listener);
      if (this.emitter.listenerCount(key) === 0) {
        for (const name of [...this.lastSent.keys()]) {
          if (name.startsWith(`${key}:`)) this.lastSent.delete(name);
        }
      }
    };
  }
}
