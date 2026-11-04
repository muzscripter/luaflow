import { redirect } from 'next/navigation';

/** The studio's code reviews are a Home card now, under "What is being monitored?". */
export default async function AuditsRedirect({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}#reviews`);
}
