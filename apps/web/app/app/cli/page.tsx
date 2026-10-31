import { Suspense } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { ApproveCli } from './approve-cli';

export const metadata = { title: 'Sign in the shipLua CLI' };

export default function ApproveCliPage() {
  return (
    <Suspense fallback={<FullPageLoading />}>
      <ApproveCli />
    </Suspense>
  );
}
