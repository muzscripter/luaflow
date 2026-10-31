import { redirect } from 'next/navigation';

/** Scheduled agents are a view of the Inbox. */
export default async function ScheduledRedirect({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/inbox?view=scheduled`);
}
