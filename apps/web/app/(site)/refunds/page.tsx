import { REFUND_POLICY } from '@luaflow/contracts';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/site/legal-document';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('refunds');

export default function RefundsPage() {
  return <LegalDocumentPage doc={REFUND_POLICY} />;
}
