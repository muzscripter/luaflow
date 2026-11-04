import { describe, expect, it } from 'vitest';
import { moduleGateView } from './module-gate-state.js';

const off = [{ id: 'economy', enabled: false }] as never;
const on = [{ id: 'economy', enabled: true }] as never;

describe('moduleGateView', () => {
  it('shows loading while the list is fetching', () => {
    expect(moduleGateView({ isPending: true, fetchStatus: 'fetching' }, 'economy')).toBe('loading');
  });
  it('opens the page when the query is held back by the two-step gate', () => {
    expect(moduleGateView({ isPending: true, fetchStatus: 'idle' }, 'economy')).toBe('open');
  });
  it('opens the page when the list failed to load', () => {
    expect(moduleGateView({ isPending: false, fetchStatus: 'idle' }, 'economy')).toBe('open');
  });
  it('closes the page when the module is off', () => {
    expect(moduleGateView({ isPending: false, fetchStatus: 'idle', data: off }, 'economy')).toBe(
      'closed',
    );
  });
  it('opens the page when the module is on', () => {
    expect(moduleGateView({ isPending: false, fetchStatus: 'idle', data: on }, 'economy')).toBe(
      'open',
    );
  });
});
