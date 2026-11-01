'use client';

import { useEffect } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useMemberLayout } from '@/lib/member-layout';

/**
 * Applies the member's density on <html> so the whole app follows: compact tightens the spacing
 * scale for big screens; roomy is the default.
 */
export function DensityEffect() {
  const { org } = useOrg();
  const density = useMemberLayout(org.id).data?.density ?? 'roomy';
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.density = density;
    return () => {
      delete root.dataset.density;
    };
  }, [density]);
  return null;
}
