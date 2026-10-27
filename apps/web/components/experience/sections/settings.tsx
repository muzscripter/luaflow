'use client';

import { ExperienceSettings } from '@/components/app/experience-settings';
import { GameProfilePanel } from '@/components/app/studio-assistant';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

export function GameSettingsPage() {
  const { project } = useExperience();
  return (
    <SectionPage title="Game settings">
      <ExperienceSettings project={project} />
      <GameProfilePanel project={project} />
    </SectionPage>
  );
}
