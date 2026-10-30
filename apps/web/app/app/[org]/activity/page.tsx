import { redirect } from 'next/navigation';

/** Team activity is the Team section of Logs. Old links keep their filters. */
export default async function ActivityRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ org: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { org } = await params;
  const { tab, person } = await searchParams;
  const next = new URLSearchParams({ tab: 'team' });
  if (typeof tab === 'string' && tab !== 'all') next.set('kind', tab);
  if (typeof person === 'string') next.set('person', person);
  redirect(`/app/${org}/logs?${next.toString()}`);
}
