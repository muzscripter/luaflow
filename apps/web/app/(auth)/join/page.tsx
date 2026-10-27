import type { Metadata } from 'next';
import { JoinStudio } from './join-studio';

export const metadata: Metadata = { title: 'Join a studio' };

export default function JoinPage() {
  return <JoinStudio />;
}
