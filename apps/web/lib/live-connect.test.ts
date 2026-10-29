import { describe, expect, it } from 'vitest';
import { newlyConnectedGame } from './live-connect';

const before = { tokenIds: new Set(['t1']), projectIds: new Set(['p1']) };
const old = { id: 't1', project: { id: 'p1', name: 'Old' } };

describe('newlyConnectedGame', () => {
  it('waits until something new appears', () => {
    expect(newlyConnectedGame(null, [], [])).toBeNull();
    expect(newlyConnectedGame(before, [old], [{ id: 'p1', name: 'Old' }])).toBeNull();
  });

  it('names the game a new Studio sign-in is linked to', () => {
    const fresh = { id: 't2', project: { id: 'p1', name: 'Harbor Tycoon' } };
    expect(newlyConnectedGame(before, [old, fresh], [])).toEqual({
      projectId: 'p1',
      name: 'Harbor Tycoon',
    });
  });

  it('falls back to a game added while waiting', () => {
    expect(newlyConnectedGame(before, [old], [{ id: 'p2', name: 'Jungle' }])).toEqual({
      projectId: 'p2',
      name: 'Jungle',
    });
  });
});
