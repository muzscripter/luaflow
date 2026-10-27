'use client';

import { Suspense } from 'react';
import { ReviewsPage } from '@/components/experience/sections/reviews';

export default function Page() {
  return (
    <Suspense>
      <ReviewsPage />
    </Suspense>
  );
}
