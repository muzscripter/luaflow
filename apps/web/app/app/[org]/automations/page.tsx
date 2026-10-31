import { redirect } from 'next/navigation';

/** Automations became the Scheduled view of the Inbox. */
export default async function AutomationsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/inbox?view=scheduled`);
}
