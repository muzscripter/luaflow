'use client';

import { Check, ChevronsUpDown } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import { useOrg } from '@/components/app/org-context';
import { StudioIcon } from '@/components/app/studio-icon';
import { cn } from '@/lib/cn';
import { useProjects } from '@/lib/queries';
import { useExperience } from './experience-context';
import { GameIcon } from './game-icon';
import { experienceSectionLabel } from './nav';

const menuItem =
  'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-fg-2 outline-none data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg';
const menuContent =
  'z-50 min-w-56 rounded-md bg-surface-2 p-1 shadow-[0_12px_32px_rgb(0_0_0/0.5)] hairline data-[state=open]:animate-fade-up';

/** Studio / Game ▾ / Section. Switching games keeps you on the same section. */
export function ExperienceBar() {
  const { org, href } = useOrg();
  const { project, href: gameHref } = useExperience();
  const pathname = usePathname();
  const section = pathname.slice(gameHref().length + 1).split('/')[0] ?? '';
  const projects = (useProjects(org.id).data ?? []).filter((p) => p.status === 'ACTIVE');
  return (
    <nav
      aria-label="Breadcrumb"
      className="sticky top-12 z-20 border-b border-line bg-bg/90 backdrop-blur lg:top-0"
    >
      <ol className="flex h-11 min-w-0 items-center gap-1 px-4 text-[13px] sm:px-6 lg:px-8">
        <li className="flex min-w-0 shrink items-center gap-1">
          <Link
            href={href()}
            className="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-fg-2 hover:bg-surface-2 hover:text-fg"
          >
            <StudioIcon org={org} className="size-4 rounded text-[9px]" />
            <span className="truncate">{org.name}</span>
          </Link>
          <span aria-hidden className="text-fg-4">
            /
          </span>
        </li>
        <li className="flex min-w-0 shrink items-center gap-1">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger className="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-fg hover:bg-surface-2 focus-visible:bg-surface-2">
              <GameIcon project={project} className="size-4 rounded text-[9px]" />
              <span className="truncate font-medium">{project.name}</span>
              <ChevronsUpDown aria-hidden className="size-3 shrink-0 text-fg-3" />
              <span className="sr-only">Switch experience</span>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="start"
                sideOffset={6}
                className={cn(menuContent, 'w-64')}
              >
                <DropdownMenu.Label className="px-2 py-1.5 text-2xs font-medium text-fg-3">
                  Experiences in {org.name}
                </DropdownMenu.Label>
                {projects.map((item) => (
                  <DropdownMenu.Item key={item.id} asChild className={menuItem}>
                    <Link
                      href={`${href(`/experiences/${item.id}`)}${section && section !== 'audits' ? `/${section}` : ''}`}
                    >
                      <GameIcon project={item} className="size-5 rounded text-2xs" />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      {item.id === project.id ? (
                        <Check className="size-3.5 text-fg-2" aria-label="Current experience" />
                      ) : null}
                    </Link>
                  </DropdownMenu.Item>
                ))}
                <DropdownMenu.Separator className="my-1 h-px bg-line" />
                <DropdownMenu.Item asChild className={menuItem}>
                  <Link href={href('/experiences')}>All experiences</Link>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          <span aria-hidden className="text-fg-4">
            /
          </span>
        </li>
        <li aria-current="page" className="truncate px-1.5 text-fg-2">
          {experienceSectionLabel(section)}
        </li>
      </ol>
    </nav>
  );
}
