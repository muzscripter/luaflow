import { redirect } from 'next/navigation';

/** The library lives on the Agent page. Old links keep their section and search. */
export default async function LibraryRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ org: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { org } = await params;
  const query = await searchParams;
  const next = new URLSearchParams();
  next.set('tab', 'library');
  const section = typeof query.tab === 'string' ? query.tab : '';
  if (section && section !== 'all') next.set('section', section);
  if (typeof query.q === 'string' && query.q) next.set('q', query.q);
  redirect(`/app/${org}/ai?${next.toString()}`);
}
