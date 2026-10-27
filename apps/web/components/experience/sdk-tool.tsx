'use client';

import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChartFrame, DashCard, InlineEmpty } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { useExperience } from './experience-context';
import { SectionPage } from './section';

/**
 * A tool page whose numbers come from the ShipLua SDK: the real layout (saved items on the left,
 * the working area on the right) with one plain line on what fills it. No sample numbers.
 */
export function SdkToolPage({
  title,
  description,
  savedLabel,
  savedEmpty,
  icon,
  areaTitle,
  areaDetail,
  fills,
}: {
  title: string;
  description: ReactNode;
  /** e.g. "Saved funnels". */
  savedLabel: string;
  savedEmpty: string;
  icon: LucideIcon;
  areaTitle: string;
  /** Why it is empty and what it needs. */
  areaDetail: ReactNode;
  /** What the working area shows once events arrive, one short item each. */
  fills: string[];
}) {
  const { href } = useExperience();
  const setUp = (
    <Button asChild variant="secondary" size="sm">
      <Link href={href('integration')}>Set up the SDK</Link>
    </Button>
  );
  return (
    <SectionPage title={title} description={description}>
      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <DashCard title={savedLabel} padding="sm" className="self-start">
          <InlineEmpty icon={icon} title={savedEmpty} />
        </DashCard>
        <div className="min-w-0 space-y-4">
          <ChartFrame
            title={areaTitle}
            state="unavailable"
            stateTitle="Needs events from the ShipLua SDK"
            stateDetail={areaDetail}
            stateAction={setUp}
            height={180}
          >
            {null}
          </ChartFrame>
          <ul className="grid gap-px overflow-hidden rounded-lg bg-line hairline sm:grid-cols-3">
            {fills.map((item) => (
              <li key={item} className="bg-surface px-3 py-2.5 text-xs text-fg-2">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SectionPage>
  );
}
