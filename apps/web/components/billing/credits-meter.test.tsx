import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CreditsMeter } from './credits-meter';

const state = vi.hoisted(() => ({
  canManage: true,
  available: 200,
  isError: false,
  planId: undefined as string | undefined,
}));
vi.mock('@/components/app/org-context', () => ({
  useOrg: () => ({
    org: { id: 'org' },
    href: (path: string) => `/app/studio${path}`,
    can: () => state.canManage,
  }),
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: vi.fn(),
  useQuery: () => ({
    isPending: false,
    data: state.isError
      ? undefined
      : {
          plan: { id: state.planId, name: 'Individual' },
          credits: {
            available: state.available,
            spentThisPeriod: 0,
            periodEnd: '2026-11-01T00:00:00Z',
          },
        },
  }),
}));

describe('dashboard credit meter', () => {
  it('shows the Free allowance with an accessible meter and billing link', () => {
    state.canManage = true;
    state.available = 200;
    state.isError = false;
    const html = renderToStaticMarkup(<CreditsMeter />);
    expect(html).toContain('200 credits left');
    expect(html).toContain('aria-label="AI credits available"');
    expect(html).toContain('href="/app/studio/billing"');
  });
  it('shows zero credits without a billing link to members who cannot access billing', () => {
    state.canManage = false;
    state.available = 0;
    state.isError = false;
    const html = renderToStaticMarkup(<CreditsMeter />);
    expect(html).toContain('0 credits left');
    expect(html).not.toContain('href=');
  });
  it('says "own key" instead of zero credits on Individual, which has no shipLua AI', () => {
    state.canManage = true;
    state.available = 0;
    state.isError = false;
    state.planId = 'FREE';
    const html = renderToStaticMarkup(<CreditsMeter />);
    expect(html).toContain('AI with your own key');
    expect(html).not.toContain('0 credits left');
    expect(html).not.toContain('<meter');
    state.planId = undefined;
  });
  it('does not report a failed balance request as zero credits', () => {
    state.isError = true;
    expect(renderToStaticMarkup(<CreditsMeter />)).toContain('Credits unavailable');
  });
});
