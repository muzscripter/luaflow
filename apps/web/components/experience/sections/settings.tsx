'use client';

import { ExperienceSettings } from '@/components/app/experience-settings';
import { GamePeoplePanel } from '@/components/app/game-access';
import { GameProfilePanel } from '@/components/app/game-profile-panel';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

export function GameSettingsPage() {
  const { project } = useExperience();
  return (
    <SectionPage title="Game settings">
      <ExperienceSettings project={project} />
      <GameProfilePanel project={project} />
      <GamePeoplePanel projectId={project.id} />
    </SectionPage>
  );
}
