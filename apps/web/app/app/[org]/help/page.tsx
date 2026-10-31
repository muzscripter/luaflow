import { redirect } from 'next/navigation';

/** Help and feedback is a tab of Learn. */
export default async function HelpRedirect({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/learn?tab=help`);
}
