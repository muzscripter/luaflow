import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FinishSignupForm } from './finish-form';

export const metadata: Metadata = { title: 'Finish creating your account' };

export default function FinishSignupPage() {
  return (
    <Suspense>
      <FinishSignupForm />
    </Suspense>
  );
}
