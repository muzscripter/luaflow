import { redirect } from 'next/navigation';

/**
 * The library's conversation list now lives on Agent. Docs stay at /library/docs and open from
 * the Agent docs tab. Query-specific bookmarks are redirected in next.config; this covers the
 * bare path.
 */
export default async function LibraryPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  redirect(`/app/${org}/ai`);
}
