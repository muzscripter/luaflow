import type { Metadata } from 'next';
import { JoinStudio } from './join-studio';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('join');

export default function JoinPage() {
  return <JoinStudio />;
}
