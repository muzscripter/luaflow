import { redirect } from 'next/navigation';

/** Studio-wide purchase handling is a Home card now, under "How is my game doing?". */
export default async function MonetizationRedirect({
  params,
}: {
  params: Promise<{ org: string }>;
}) {
  const { org } = await params;
  redirect(`/app/${org}#monetization`);
}
