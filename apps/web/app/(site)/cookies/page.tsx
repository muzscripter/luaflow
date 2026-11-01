import { COOKIE_POLICY } from '@luaflow/contracts';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/site/legal-document';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('cookies');

export default function CookiesPage() {
  return <LegalDocumentPage doc={COOKIE_POLICY} />;
}
