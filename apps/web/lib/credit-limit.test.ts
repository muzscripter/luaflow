import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, apiUpload } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('credit and plan limit upgrade prompt', () => {
  function browser(code = 'plan_limit_reached') {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal(
      'CustomEvent',
      class {
        constructor(
          readonly type: string,
          readonly init: unknown,
        ) {}
      },
    );
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ error: { code, message: 'Limit reached' } }), {
            status: 402,
          }),
        ),
    );
    return dispatchEvent;
  }
  it.each(['fetch', 'upload'])(
    'prompts for an org limit from %s while preserving the error',
    async (kind) => {
      const dispatch = browser();
      const request =
        kind === 'fetch'
          ? apiFetch('/orgs/studio-1/conversations', { method: 'POST' })
          : apiUpload('/orgs/studio-1/audits', new Blob(['test']), 'csrf');
      await expect(request).rejects.toMatchObject({
        status: 402,
        body: { code: 'plan_limit_reached' },
      });
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'shiplua:plan-limit',
          init: { detail: { orgId: 'studio-1', message: 'Limit reached' } },
        }),
      );
    },
  );
  it('does not prompt for unrelated failures', async () => {
    const dispatch = browser('forbidden');
    await expect(apiFetch('/orgs/studio-1/tasks')).rejects.toThrow();
    expect(dispatch).not.toHaveBeenCalled();
  });
  it('does not associate another endpoint with the current workspace', async () => {
    const dispatch = browser();
    await expect(apiFetch('/auth/me')).rejects.toThrow();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
