import { TERMS_OF_SERVICE } from '@luaflow/contracts';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/site/legal-document';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('terms');

export default function TermsPage() {
  return <LegalDocumentPage doc={TERMS_OF_SERVICE} />;
}
