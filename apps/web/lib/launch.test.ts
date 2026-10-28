import { describe, expect, it } from 'vitest';
import { getLaunchCountdown, LAUNCH_DATE } from './launch';

describe('launch countdown', () => {
  const launch = Date.parse(LAUNCH_DATE);

  it('counts down to midnight UTC on November 25', () => {
    expect(getLaunchCountdown(Date.parse('2026-10-28T00:00:00Z'))).toEqual({
      days: 28,
      hours: 0,
      minutes: 0,
      seconds: 0,
      launched: false,
    });
    expect(getLaunchCountdown(launch - 90061000)).toEqual({
      days: 1,
      hours: 1,
      minutes: 1,
      seconds: 1,
      launched: false,
    });
  });

  it('keeps the last partial second and rolls over units', () => {
    expect(getLaunchCountdown(launch - 1).seconds).toBe(1);
    expect(getLaunchCountdown(launch - 60000)).toMatchObject({ minutes: 1, seconds: 0 });
    expect(getLaunchCountdown(launch - 3600000)).toMatchObject({ hours: 1, minutes: 0 });
  });

  it('stays at zero from launch onward', () => {
    for (const now of [launch, launch + 1, launch + 86400000]) {
      expect(getLaunchCountdown(now)).toEqual({
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0,
        launched: true,
      });
    }
  });
});
