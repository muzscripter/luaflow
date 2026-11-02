/**
 * The newest version of each piece a studio installs. The API compares installed versions with
 * these for check_update; a test in apps/cli keeps them equal to each app's package.json.
 */
export const RELEASES = {
  studioPlugin: '0.18.0',
  sdk: '0.2.0',
  cli: '0.11.2',
} as const;

export type ReleaseComponent = keyof typeof RELEASES;

function parts(value: string): number[] {
  return (value.match(/\d+/g) ?? []).map(Number);
}

/** True when `latest` is a higher dotted version than `installed`. */
export function isNewerVersion(latest: string, installed: string): boolean {
  const a = parts(latest);
  const b = parts(installed);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const x = a[index] ?? 0;
    const y = b[index] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}
