import type { Metadata } from 'next';
import { AcceptInvitation } from './accept-invitation';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('invite');

export default function InvitePage() {
  return <AcceptInvitation />;
}
