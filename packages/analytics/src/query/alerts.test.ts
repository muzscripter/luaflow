import { describe, expect, it } from 'vitest';
import { buildAlerts, type AlertAnomaly } from './alerts.js';

const GAME = '0190f000-0000-7000-8000-000000000001';
const OTHER = '0190f000-0000-7000-8000-000000000002';
const projects = new Map([[GAME, 'Garden Rush']]);

const anomaly = (overrides: Partial<AlertAnomaly>): AlertAnomaly => ({
  projectId: GAME,
  metric: 'DailyActiveUsers',
  day: '2026-10-25',
  value: 680,
  expected: 1000,
  direction: 'down',
  detectedAt: new Date('2026-10-26T03:00:00Z'),
  ...overrides,
});

describe('buildAlerts', () => {
  it('groups a game day, puts bad news first and names the release just before', () => {
    const [alert, ...rest] = buildAlerts(
      [
        anomaly({ metric: 'DailyRevenue', direction: 'up', value: 9000, expected: 3000 }),
        anomaly({}),
      ],
      [
        { projectId: GAME, name: 'Pets update', releasedAt: new Date('2026-10-24T18:00:00Z') },
        { projectId: GAME, name: 'Old one', releasedAt: new Date('2026-10-10T18:00:00Z') },
      ],
      projects,
    );
    expect(rest).toEqual([]);
    expect(alert?.bad).toBe(true);
    expect(alert?.title).toBe('Daily active users dropped in Garden Rush and 1 more');
    expect(alert?.body[0]).toMatch(/dropped to 680, against about 1,000 .*32% below usual/);
    expect(alert?.body.at(-1)).toMatch(/Pets update.*timing, not proof/);
    expect(alert?.body.join(' ')).not.toMatch(/Old one/);
    expect(alert?.question).toMatch(/What most likely caused this/);
  });

  it('says when no release was logged and skips games the member cannot see', () => {
    const alerts = buildAlerts(
      [
        anomaly({ metric: 'ClientCrashRate15m', direction: 'up', value: 4, expected: 1 }),
        anomaly({ projectId: OTHER }),
      ],
      [],
      projects,
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.bad).toBe(true);
    expect(alerts[0]?.body.at(-1)).toMatch(/No release was logged/);
  });

  it('words a peak player decline as a week against the week before', () => {
    const [alert] = buildAlerts(
      [anomaly({ metric: 'PeakConcurrentPlayers', value: 740, expected: 1000 })],
      [],
      projects,
    );
    expect(alert?.bad).toBe(true);
    expect(alert?.title).toBe('Peak concurrent players fell for a week in Garden Rush');
    expect(alert?.body[0]).toBe(
      'Peak concurrent players averaged 740 over the last 7 days, down 26% from 1,000 the 7 days before.',
    );
  });

  it('leads with a week-long peak player decline over a single unusual day', () => {
    const [alert] = buildAlerts(
      [anomaly({}), anomaly({ metric: 'PeakConcurrentPlayers', value: 740, expected: 1000 })],
      [],
      projects,
    );
    expect(alert?.title).toBe('Peak concurrent players fell for a week in Garden Rush and 1 more');
    expect(alert?.body[1]).toMatch(/Daily active users dropped/);
  });
});
