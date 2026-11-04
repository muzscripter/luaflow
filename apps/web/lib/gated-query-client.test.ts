import { QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { GatedQueryClient } from './gated-query-client';

const ORG = '01a18662-4492-748b-b2c0-3f6e432da4ad';
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function watch(client: GatedQueryClient, queryKey: unknown[], enabled?: boolean) {
  const queryFn = vi.fn(() => Promise.resolve('ok'));
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn,
    ...(enabled === undefined ? {} : { enabled }),
  });
  const unsubscribe = observer.subscribe(() => undefined);
  return { queryFn, observer, unsubscribe };
}

describe('GatedQueryClient', () => {
  it('holds back only the paused studio, even when a query sets enabled itself', async () => {
    const client = new GatedQueryClient();
    client.setPausedOrg(ORG);
    const studio = watch(client, ['orgs', ORG, 'projects']);
    const explicit = watch(client, ['tokens', ORG], true);
    const account = watch(client, ['me']);
    const other = watch(client, ['orgs', 'another-org', 'projects']);
    await tick();
    expect(studio.queryFn).not.toHaveBeenCalled();
    expect(explicit.queryFn).not.toHaveBeenCalled();
    expect(studio.observer.getCurrentResult().fetchStatus).toBe('idle');
    expect(account.queryFn).toHaveBeenCalledOnce();
    expect(other.queryFn).toHaveBeenCalledOnce();
    for (const q of [studio, explicit, account, other]) q.unsubscribe();
  });

  it('fetches the held-back queries once the gate is met', async () => {
    const client = new GatedQueryClient();
    client.setPausedOrg(ORG);
    const studio = watch(client, ['orgs', ORG, 'members']);
    const off = watch(client, ['orgs', ORG, 'invitations'], false);
    await tick();
    expect(studio.queryFn).not.toHaveBeenCalled();
    client.setPausedOrg(null);
    await tick();
    expect(studio.queryFn).toHaveBeenCalledOnce();
    expect(studio.observer.getCurrentResult().data).toBe('ok');
    // A query its own code disabled stays disabled.
    expect(off.queryFn).not.toHaveBeenCalled();
    studio.unsubscribe();
    off.unsubscribe();
  });
});
