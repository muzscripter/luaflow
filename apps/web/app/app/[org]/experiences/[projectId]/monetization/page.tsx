'use client';

import { Suspense } from 'react';
import { MonetizationPage } from '@/components/experience/sections/monetization';

export default function Page() {
  return (
    <Suspense>
      <MonetizationPage />
    </Suspense>
  );
}
