import { describe, expect, it, vi } from 'vitest';
import { subscribeLive } from './use-live-sync';

describe('live sync', () => {
  it('opens the game stream and calls back on each update until closed', () => {
    const listeners: Record<string, () => void> = {};
    const close = vi.fn();
    const open = vi.fn((_url: string) => ({
      addEventListener: (name: string, listener: () => void) => {
        listeners[name] = listener;
      },
      close,
    }));
    const onUpdate = vi.fn();
    const stop = subscribeLive('org-1', 'game-1', onUpdate, open as never);
    expect(open.mock.calls[0]?.[0]).toMatch(/\/v1\/orgs\/org-1\/projects\/game-1\/live$/);
    listeners.update?.();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    stop();
    expect(close).toHaveBeenCalled();
  });
});
