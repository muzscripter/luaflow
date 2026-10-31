import { PRIVACY_POLICY } from '@luaflow/contracts';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/site/legal-document';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('privacy');

export default function PrivacyPage() {
  return <LegalDocumentPage doc={PRIVACY_POLICY} />;
}
