import { redirect } from 'next/navigation';

/** Personal agent sessions are a tab of Logs. */
export default async function WorkLogRedirect({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/logs?tab=work`);
}
