import { redirect } from 'next/navigation';

/** Anomalies are a tab of Health. */
export default async function AnomaliesRedirect({
  params,
}: {
  params: Promise<{ org: string; projectId: string }>;
}) {
  const { org, projectId } = await params;
  redirect(`/app/${org}/experiences/${projectId}/health?tab=anomalies`);
}
