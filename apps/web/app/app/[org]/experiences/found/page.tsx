import { redirect } from 'next/navigation';

/** Found on Roblox is a tab on Experiences. */
export default async function FoundExperiencesPage({
  params,
}: {
  params: Promise<{ org: string }>;
}) {
  const { org } = await params;
  redirect(`/app/${org}/experiences?tab=found`);
}
