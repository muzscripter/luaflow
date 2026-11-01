'use client';

import { Suspense } from 'react';
import { IntegrationPage } from '@/components/experience/sections/integration';

export default function Page() {
  return (
    <Suspense>
      <IntegrationPage />
    </Suspense>
  );
}
