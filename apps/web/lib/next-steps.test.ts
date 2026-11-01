import type { AssistantRunDto, GameProfileDto, ProjectDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { stepsFor } from './next-steps';

const NOW = Date.parse('2026-10-26T12:00:00Z');
const project = {
  id: 'p1',
  name: 'Obby',
  openFindings: { CRITICAL: 0, HIGH: 0, MEDIUM: 1, LOW: 0, INFO: 0 },
  lastAudit: { id: 'a1' },
} as unknown as ProjectDto;
const profile: GameProfileDto = {
  projectId: 'p1',
  genre: 'Obby',
  audience: null,
  coreLoop: null,
  goals: null,
  monetizationNotes: null,
  updateCadence: 'WEEKLY',
  nextUpdateAt: '2026-10-30',
  updatedAt: '2026-10-01T00:00:00.000Z',
};
const run = (task: string, createdAt: string) =>
  ({ task, status: 'SUCCEEDED', createdAt }) as unknown as AssistantRunDto;
const titles = (steps: ReturnType<typeof stepsFor>) => steps.map((s) => s.title);

describe('next steps', () => {
  it('asks for a plan when an update is close or the last plan is stale', () => {
    const steps = stepsFor(project, profile, { items: [], total: 0 }, [], '/app/s', NOW);
    expect(titles(steps)).toContain('Plan the next Obby update');
    expect(steps.find((s) => s.key.endsWith(':plan'))?.detail).toContain('in 4 days');
    const fresh = stepsFor(
      project,
      { ...profile, nextUpdateAt: null },
      { items: [], total: 0 },
      [run('UPDATE_PLAN', '2026-10-25T00:00:00Z')],
      '/app/s',
      NOW,
    );
    expect(titles(fresh)).not.toContain('Plan the next Obby update');
  });

  it('counts only feedback newer than the last summary', () => {
    const items = [
      { createdAt: '2026-10-26T10:00:00Z' },
      { createdAt: '2026-10-20T10:00:00Z' },
    ] as never;
    const steps = stepsFor(
      project,
      profile,
      { items, total: 2 },
      [run('FEEDBACK_THEMES', '2026-10-22T00:00:00Z')],
      '/app/s',
      NOW,
    );
    expect(steps.find((s) => s.key.endsWith(':themes'))?.detail).toBe(
      '1 new comment since the last summary.',
    );
  });

  it('puts urgent findings and missing basics first, and suggests nothing without data', () => {
    const urgent = {
      ...project,
      openFindings: { ...project.openFindings, HIGH: 2 },
      lastAudit: null,
    };
    const steps = stepsFor(
      urgent,
      { ...profile, updatedAt: null },
      { items: [], total: 0 },
      [],
      '/app/s',
      NOW,
    );
    expect(steps[0]?.title).toBe('Fix 2 urgent issues in Obby');
    expect(titles(steps)).toEqual(
      expect.arrayContaining(['Run the first code review of Obby', 'Tell shipLua about Obby']),
    );
    expect(stepsFor(project, undefined, undefined, undefined, '/app/s', NOW)).toEqual([]);
  });
});
