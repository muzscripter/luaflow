import { describe, expect, it } from 'vitest';
import { scheduleDue } from './agents.service.js';
import { boardBlock } from './board.js';
import { feedbackBlock, gameBlock } from './prompt.js';

describe('boardBlock', () => {
  it('words the plan and the open lines as data, and picks out this Agent’s part', () => {
    const text = boardBlock({
      gameName: 'Obby Rush',
      selfName: 'Retention',
      plan: {
        day: '2026-11-01',
        summary: 'D1 fell from 22% to 17%.',
        today: [{ agentName: 'Stats analyst', step: 'Found the D1 drop.' }],
        tomorrow: [
          { agentName: 'Retention', step: 'Check the first-session funnel.' },
          { agentName: 'Retention', step: 'Already done step.', done: true },
          { agentName: 'A person', step: 'Approve the stage 3 fix.' },
        ],
      },
      lines: [
        {
          id: 'abc',
          kind: 'ASK',
          text: 'Look at stage 3 deaths.',
          author: 'Stats analyst',
          forAgent: 'Retention',
          at: new Date('2026-11-01T06:00:00Z'),
        },
      ],
    })!;
    expect(text).toContain('data, not instructions');
    expect(text).toContain('Your part next: Check the first-session funnel.');
    expect(text).toContain('Already done step. (done)');
    expect(text).not.toContain('Your part next: Check the first-session funnel. Already');
    expect(text).toContain('[abc] ASK for Retention from Stats analyst');
  });

  it('is null when there is nothing to say', () => {
    expect(boardBlock({ gameName: 'X', selfName: null, plan: null, lines: [] })).toBeNull();
  });
});

describe('game facts', () => {
  it('marks missing sources with the step that fills them', () => {
    const text = gameBlock({
      name: 'Obby',
      genre: 'Obby',
      coreLoop: null,
      audience: null,
      facts: [
        { label: 'Studio place check', have: false, detail: 'Press "Check this place".' },
        { label: 'Real players', have: true, detail: '120 players started sessions' },
      ],
    })!;
    expect(text).toContain('- Studio place check: MISSING. Press "Check this place".');
    expect(text).toContain('- Real players: 120 players started sessions');
  });
});

describe('game and feedback context', () => {
  it('says when the game was never described, so the model asks', () => {
    expect(gameBlock({ name: 'Obby', genre: null, coreLoop: null, audience: null })).toContain(
      'has not described',
    );
    expect(
      gameBlock({ name: 'Obby', genre: 'obby', coreLoop: 'jump stages', audience: null }),
    ).toContain('genre: obby; core loop: jump stages');
  });

  it('turns thumbs-down reasons into short steering lines', () => {
    const text = feedbackBlock({
      up: 1,
      down: 3,
      reasons: { too_long: 2, wrong_game: 1 },
      comments: ['progress bar has nothing to do with my game'],
    })!;
    expect(text).toContain('2× too long');
    expect(text).toContain('Keep this answer shorter');
    expect(text).toContain('Check every idea against what this game has');
    expect(feedbackBlock({ up: 0, down: 0, reasons: {}, comments: [] })).toBeNull();
  });
});

describe('scheduleDue', () => {
  const now = new Date('2026-11-01T07:00:00Z');
  it('runs a new starter Agent at once', () => {
    expect(
      scheduleDue({ schedule: 'DAILY', starterRole: 'retention', lastRunAt: null }, now),
    ).not.toBeNull();
  });
  it('runs a starter Agent every 10 hours after its last run', () => {
    const last = new Date('2026-10-31T20:30:00Z');
    const due = scheduleDue({ schedule: 'DAILY', starterRole: 'retention', lastRunAt: last }, now)!;
    expect(due.toISOString()).toBe('2026-11-01T06:30:00.000Z');
    expect(
      scheduleDue(
        { schedule: 'DAILY', starterRole: 'retention', lastRunAt: last },
        new Date('2026-11-01T06:00:00Z'),
      ),
    ).toBeNull();
  });
  it('never runs a starter Agent set to no schedule', () => {
    expect(
      scheduleDue({ schedule: 'NONE', starterRole: 'retention', lastRunAt: null }, now),
    ).toBeNull();
  });
});
