import { redirect } from 'next/navigation';

/** Automations became scheduled agents; old links land there. */
export default async function AutomationsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/scheduled`);
}
