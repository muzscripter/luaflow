import { DATA_USE_POLICY } from '@luaflow/contracts';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/site/legal-document';

export const metadata: Metadata = {
  title: 'Data Use Policy',
  description:
    'Draft for lawyer review: how shipLua uses your studio data, your players’ data and AI.',
};

export default function DataUsePage() {
  return <LegalDocumentPage doc={DATA_USE_POLICY} />;
}
