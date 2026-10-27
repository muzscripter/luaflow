'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FeatureIntro } from '@/components/app/feature-intro';
import { MonetizationTable } from '@/components/app/monetization-table';
import { Button } from '@/components/ui/button';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useExperience } from '../experience-context';
import { LinesPreview } from '../previews';
import {
  BuildingNote,
  ConnectAnalyticsButton,
  SectionPage,
  analyticsNotice,
  useAnalyticsRow,
} from '../section';

const TABS = [
  { value: 'revenue', label: 'Revenue' },
  { value: 'store', label: 'Store items' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export function MonetizationPage() {
  const { project, href } = useExperience();
  const params = useSearchParams();
  const router = useRouter();
  const tab: Tab = params.get('tab') === 'store' ? 'store' : 'revenue';
  const { row, connected } = useAnalyticsRow();
  return (
    <SectionPage title="Monetization">
      <SegmentedTabs
        label="Monetization"
        tabs={TABS}
        value={tab}
        onChange={(value) =>
          router.replace(
            value === 'revenue' ? href('monetization') : `${href('monetization')}?tab=store`,
            {
              scroll: false,
            },
          )
        }
      />
      {tab === 'store' ? (
        <MonetizationTable projects={[project]} />
      ) : (
        <FeatureIntro
          notice={analyticsNotice(row)}
          title="Know what earns, and who pays"
          description={
            <>
              <p>
                Daily Robux revenue by source, paying players, payer conversion and average revenue
                per payer, from Roblox’s analytics.
              </p>
              <p>Your developer products and game passes are under Store items.</p>
            </>
          }
          actions={
            connected ? (
              <>
                <Button asChild variant="secondary">
                  <Link href={href()}>See revenue on Game home</Link>
                </Button>
                <BuildingNote />
              </>
            ) : (
              <ConnectAnalyticsButton row={row} />
            )
          }
          preview={<LinesPreview label="Robux per day" />}
          notes={[
            {
              title: 'Revenue by source',
              body: 'Developer products, game passes, subscriptions and engagement payouts apart.',
            },
            {
              title: 'Payers',
              body: 'How many players pay, what share of players that is, and how much they spend.',
            },
            {
              title: 'Store items',
              body: 'Every developer product and game pass with its price, read from Roblox.',
            },
          ]}
        />
      )}
    </SectionPage>
  );
}
