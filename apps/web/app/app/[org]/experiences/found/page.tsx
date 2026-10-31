import { redirect } from 'next/navigation';

/** Found games live on Experiences. Keep the old path so Roblox OAuth can return here. */
export default async function FoundExperiencesRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ org: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { org } = await params;
  const query = await searchParams;
  const next = new URLSearchParams();
  next.set('tab', 'found');
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === 'string') next.set(key, value);
  }
  redirect(`/app/${org}/experiences?${next.toString()}`);
}
