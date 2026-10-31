import { redirect } from 'next/navigation';

/** Player spread is a chart type of Explore. A preset in the old link carries over. */
export default async function DistributionsRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ org: string; projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { org, projectId } = await params;
  const { preset } = await searchParams;
  const next = new URLSearchParams({ kind: 'spread' });
  if (typeof preset === 'string') next.set('preset', preset);
  redirect(`/app/${org}/experiences/${projectId}/explore?${next.toString()}`);
}
