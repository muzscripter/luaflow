import { redirect } from 'next/navigation';

/** Scheduled agents are a tab on Agents and approvals. */
export default async function ScheduledPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/operations?tab=scheduled`);
}
