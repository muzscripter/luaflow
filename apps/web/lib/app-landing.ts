/**
 * Where `/app` sends a signed-in member. One studio opens Home directly so the real
 * Command Center is the first paint; several studios keep the picker.
 */
export function resolveAppLanding(args: {
  orgCount: number;
  singleSlug?: string;
  onboarded: boolean;
}): string {
  if (args.orgCount === 0) {
    return args.onboarded ? '/app/new' : '/app/welcome';
  }
  if (args.orgCount === 1 && args.singleSlug) {
    return `/app/${args.singleSlug}`;
  }
  return '/app/studios';
}
