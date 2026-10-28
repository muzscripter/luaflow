import { redirect } from 'next/navigation';

/** Automations became the Scheduled tab of Agents and approvals. */
export default async function AutomationsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/operations?tab=scheduled`);
}
