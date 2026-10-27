'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { createContext, useContext, type ReactNode } from 'react';

interface ExperienceContextValue {
  project: ProjectDto;
  /** The experience's own path; pass a section slug such as "health". */
  href: (slug?: string) => string;
}

const ExperienceContext = createContext<ExperienceContextValue | null>(null);

export function ExperienceProvider({
  project,
  base,
  children,
}: {
  project: ProjectDto;
  base: string;
  children: ReactNode;
}) {
  const value: ExperienceContextValue = {
    project,
    href: (slug = '') => (slug ? `${base}/${slug}` : base),
  };
  return <ExperienceContext.Provider value={value}>{children}</ExperienceContext.Provider>;
}

export function useExperience(): ExperienceContextValue {
  const value = useContext(ExperienceContext);
  if (!value) {
    throw new Error('useExperience must be used inside an experience layout');
  }
  return value;
}
