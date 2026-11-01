import type { ExperimentDto, LiveOpsEventDto, ReleaseDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { chartMarkers } from './chart-markers';

const P = 'p1';
const release = (name: string, releasedAt: string | null, projectId: string | null = P) =>
  ({ name, releasedAt, projectId }) as ReleaseDto;
const event = (name: string, startsAt: string, project: string | null = P, status = 'PLANNED') =>
  ({
    name,
    startsAt,
    status,
    project: project ? { id: project, name: 'g' } : null,
  }) as LiveOpsEventDto;
const test = (name: string, startedAt: string | null) => ({ name, startedAt }) as ExperimentDto;

describe('chartMarkers', () => {
  it('marks updates, events and tests for this game only, one line per day', () => {
    const markers = chartMarkers({
      projectId: P,
      releases: [
        release('v2', '2026-10-05T10:00:00Z'),
        release('other', '2026-10-06T00:00:00Z', 'p2'),
        release('draft', null),
      ],
      events: [
        event('Halloween', '2026-10-05T00:00:00Z'),
        event('gone', '2026-10-07T00:00:00Z', P, 'CANCELED'),
      ],
      tests: [test('Price A/B', '2026-10-03T00:00:00Z'), test('draft', null)],
    });
    expect(markers).toEqual([
      { x: '2026-10-03', label: 'Test: Price A/B' },
      { x: '2026-10-05', label: 'Update: v2 · Event: Halloween' },
    ]);
  });
});
