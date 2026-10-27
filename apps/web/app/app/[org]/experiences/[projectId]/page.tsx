'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { useExperience } from '@/components/experience/experience-context';
import { GameHomePage } from '@/components/experience/sections/game-home';

/** Tabs from before each section got its own page, so old links and AI citations still land. */
const LEGACY_TAB: Record<string, string> = {
  reviews: 'reviews',
  findings: 'reviews',
  audits: 'reviews',
  store: 'monetization?tab=store',
  feedback: 'feedback',
  settings: 'settings',
  assistant: 'settings',
  integrations: 'integration',
  health: 'health',
};

export default function GameHomeRoute() {
  return (
    <Suspense>
      <GameHome />
    </Suspense>
  );
}

function GameHome() {
  const { href } = useExperience();
  const params = useSearchParams();
  const router = useRouter();
  const legacy = LEGACY_TAB[params.get('tab') ?? ''];
  useEffect(() => {
    if (!legacy) return;
    const upload = params.get('upload') === '1' ? '?upload=1' : '';
    router.replace(`${href(legacy)}${upload}`);
  }, [legacy, params, router, href]);
  if (legacy) return null;
  return <GameHomePage />;
}
