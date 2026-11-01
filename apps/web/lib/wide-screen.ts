/** Views built around big tables or wide charts; everything else reads fine on a phone. */
const WIDE_ONLY = new Set([
  'dashboards',
  'explore',
  'funnels',
  'distributions',
  'experiments',
  'configs',
  'segments',
  'anomalies',
  'audits',
  'admin',
]);

/** True when a whole path segment names a wide-only view (not just a substring of one). */
export function needsWideScreen(pathname: string): boolean {
  return pathname.split('/').some((segment) => WIDE_ONLY.has(segment));
}
