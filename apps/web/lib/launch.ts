export const LAUNCH_DATE = '2026-11-25T00:00:00Z';
export const LAUNCH_LABEL = 'November 25, 2026';

export function getLaunchCountdown(now: number) {
  const secondsLeft = Math.max(0, Math.ceil((Date.parse(LAUNCH_DATE) - now) / 1000));
  return {
    days: Math.floor(secondsLeft / 86400),
    hours: Math.floor((secondsLeft % 86400) / 3600),
    minutes: Math.floor((secondsLeft % 3600) / 60),
    seconds: secondsLeft % 60,
    launched: secondsLeft === 0,
  };
}
