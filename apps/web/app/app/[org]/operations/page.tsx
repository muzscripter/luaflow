import { redirect } from 'next/navigation';
import { operationsTarget } from '@/lib/brain-tabs';

/** Agents and approvals is part of the Brain page now; old links open the matching tab. */
export default async function OperationsRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ org: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { org } = await params;
  redirect(`/app/${org}${operationsTarget(await searchParams)}`);
}
