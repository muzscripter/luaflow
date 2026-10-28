import { redirect } from 'next/navigation';

/** Scheduled agents are a tab of Agents and approvals. */
export default async function ScheduledRedirect({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/operations?tab=scheduled`);
}
