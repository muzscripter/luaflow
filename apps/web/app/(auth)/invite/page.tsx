import type { Metadata } from 'next';
import { AcceptInvitation } from './accept-invitation';

export const metadata: Metadata = { title: 'Join a workspace' };

export default function InvitePage() {
  return <AcceptInvitation />;
}
