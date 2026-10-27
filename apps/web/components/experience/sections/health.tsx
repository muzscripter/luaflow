'use client';

import { GameHealth } from '@/components/app/game-health';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

export function HealthPage() {
  const { project } = useExperience();
  return (
    <SectionPage
      title="Health"
      description="Crash rate, memory and frame rate from Roblox. Roblox keeps these for 28 days."
    >
      <GameHealth project={project} />
    </SectionPage>
  );
}
