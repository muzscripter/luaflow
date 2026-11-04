'use client';

import { AccessState } from '@/components/app/access-state';
import type { ProjectDto } from '@luaflow/contracts';
import { CheckCircle2, CircleDashed, Clock } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CapabilityList, ConnectionStatus } from '@/components/app/connections';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { AccessBadge, AccessDetail } from '@/components/insights/access';
import { DemoDataBadge, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { timeAgo } from '@/lib/format';
import { useCapabilities, useConnections } from '@/lib/queries';
import { useSdkStatus } from '@/lib/sdk-setup';
import { SdkSetup } from '@/components/experimentation/integration-page';
import { ConnectRobloxAction } from '../connect-roblox';
import { useExperience } from '../experience-context';
import { RobloxReturn } from '../roblox-return';
import { SectionPage } from '../section';
import { useSetupStatus } from '../setup-status';

/** Where this game's data comes from, GameAnalytics' Integration tab for Roblox. */
export function IntegrationPage() {
  const { project } = useExperience();
  return (
    <SectionPage
      title="Integration"
      description={
        <>
          Where this game’s numbers come from: Roblox analytics, the Studio plugin and the shipLua
          SDK. <LearnMore href="/docs/integrations" />
        </>
      }
    >
      <RobloxReturn />
      <DataSources />
      <RobloxConnections project={project} />
      <SdkSetup />
    </SectionPage>
  );
}

function SourceRow({
  title,
  status,
  children,
  action,
}: {
  title: string;
  status: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:gap-6">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm font-medium text-fg">{title}</p>
          {status}
        </div>
        {children ? <div className="mt-1.5 text-sm text-fg-3">{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </li>
  );
}

function Plain({ icon: Icon, tone, label }: { icon: typeof Clock; tone: string; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${tone}`}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

function DataSources() {
  const { href } = useOrg();
  const { analytics, studio, studioConnected, pending } = useSetupStatus();
  if (pending) return <LoadingState />;
  const lastStudio = studio
    .map((token) => token.lastUsedAt)
    .filter((value): value is string => value !== null)
    .sort()
    .at(-1);
  return (
    <Panel title="Data sources" bodyClassName="p-0">
      <ul className="divide-y divide-line">
        <SourceRow
          title="Roblox analytics"
          status={analytics.row ? <AccessBadge state={analytics.row.state} /> : null}
          action={<ConnectRobloxAction row={analytics.row} />}
        >
          {analytics.row ? (
            <AccessDetail row={analytics.row} showReconnect={false} />
          ) : (
            'Players, retention, revenue and performance from Roblox’s Analytics Query API.'
          )}
        </SourceRow>
        <SourceRow
          title="Studio plugin"
          status={
            studioConnected ? (
              <Plain icon={CheckCircle2} tone="text-ok" label="Signed in" />
            ) : (
              <Plain icon={CircleDashed} tone="text-fg-2" label="Not signed in" />
            )
          }
          action={
            studioConnected ? null : (
              <Button asChild size="sm">
                <Link href={`${href('/settings')}?tab=studio`}>Install the plugin</Link>
              </Button>
            )
          }
        >
          {studioConnected
            ? `Last used ${lastStudio ? timeAgo(lastStudio) : 'not yet'}. Scripts reach code reviews straight from Studio.`
            : 'Sends your scripts for code reviews and keeps this game in sync, without exporting files.'}
        </SourceRow>
        <SourceRow title="shipLua event SDK" status={<SdkStage />}>
          Your own events, such as level complete or shop opened, for funnels and player spread. Set
          it up below.
        </SourceRow>
      </ul>
    </Panel>
  );
}

function SdkStage() {
  const { org } = useOrg();
  const { project } = useExperience();
  const status = useSdkStatus(org.id, project.id);
  const stage = status.data?.stage;
  if (!stage) return null;
  return stage === 'receiving_events' ? (
    <Plain icon={CheckCircle2} tone="text-ok" label="Receiving events" />
  ) : stage === 'receiving_test_events' ? (
    <Plain icon={Clock} tone="text-fg-2" label="Test events only" />
  ) : stage === 'stale' ? (
    <Plain icon={Clock} tone="text-status-warn" label="No events lately" />
  ) : (
    <Plain icon={CircleDashed} tone="text-fg-2" label="Not set up" />
  );
}

function RobloxConnections({ project }: { project: ProjectDto }) {
  const { org, href, can } = useOrg();
  const allowed = can('connection.read');
  const connections = useConnections(org.id, allowed);
  const linked = (connections.data?.items ?? []).filter(
    (c) => c.status !== 'REVOKED' && c.projectIds.includes(project.id),
  );
  const waiting = linked.some((c) => !c.lastVerifiedAt);
  const capabilities = useCapabilities(org.id, project.id, waiting);
  if (!allowed) {
    return <AccessState reason="role" action="view Roblox connections" />;
  }
  if (connections.isPending) {
    return <LoadingState />;
  }
  const manage = (
    <Button asChild variant="ghost" size="sm">
      <Link href={href('/integrations')}>Manage</Link>
    </Button>
  );
  // Data sources above already says what to do when nothing is connected.
  if (linked.length === 0) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel
        title="What Roblox allows"
        className="lg:col-span-2"
        description={
          waiting && !capabilities.data?.length
            ? 'Checking with Roblox…'
            : 'Read-only permissions this experience’s connections grant.'
        }
        bodyClassName="py-1"
      >
        <CapabilityList statuses={capabilities.data ?? []} />
      </Panel>
      <Panel title="Connections" actions={manage}>
        <ul className="space-y-3">
          {linked.map((connection) => (
            <li key={connection.id} className="space-y-1">
              <p className="flex flex-wrap items-center gap-2 text-sm text-fg">
                {connection.label}
                {connection.isMock ? <DemoDataBadge label="Demo data" /> : null}
              </p>
              <ConnectionStatus status={connection.status} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
