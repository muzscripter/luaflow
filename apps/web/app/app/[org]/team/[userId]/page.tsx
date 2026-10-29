'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { ContributionHeatmap } from '@/components/profile/contribution-heatmap';
import { GameMilestones } from '@/components/profile/game-milestones';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { useContributions } from '@/lib/profile';
import { useMe } from '@/lib/queries';

/** A member's page: their year of work in this studio and the studio's player milestones. */
export default function MemberProfilePage() {
  const { org, href } = useOrg();
  const params = useParams<{ userId: string }>();
  const me = useMe();
  const userId = params.userId === 'me' ? me.data?.user.id : params.userId;
  const contributions = useContributions(org.id, userId);
  const person = contributions.data?.user;
  const self = person && person.id === me.data?.user.id;
  return (
    <>
      <PageHeader
        title={person ? person.displayName : 'Profile'}
        description={
          person
            ? [person.username ? `@${person.username}` : null, person.title, org.name]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        actions={
          <div className="flex gap-2">
            {self ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={href('/settings?tab=account')}>Edit profile</Link>
              </Button>
            ) : null}
            <Button asChild size="sm" variant="ghost">
              <Link href={href('/team')}>
                <ArrowLeft aria-hidden />
                Team
              </Link>
            </Button>
          </div>
        }
      />
      <PageBody className="max-w-4xl space-y-6">
        <Panel
          title="Studio activity"
          description={`What they did in ${org.name}: tasks, comments, updates, LiveOps events, docs and Brain messages.`}
        >
          <QueryState query={contributions} permission="see this person's activity">
            {(data) => <ContributionHeatmap data={data} />}
          </QueryState>
        </Panel>
        <Panel title="Player milestones" description="Concurrent players for this studio's games.">
          <GameMilestones />
        </Panel>
      </PageBody>
    </>
  );
}
