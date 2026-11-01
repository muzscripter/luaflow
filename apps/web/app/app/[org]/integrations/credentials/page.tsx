'use client';

import { AccessState } from '@/components/app/access-state';
import type {
  AgentTokenListDto,
  ConnectionDto,
  IntegrationStatusDto,
  ServiceStatusDto,
} from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Lock } from 'lucide-react';
import Link from 'next/link';
import { ConnectionStatus, methodLabel } from '@/components/app/connections';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Panel, StatusDot, Tag } from '@/components/ui/misc';
import { errorMessage } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
import { useConnections, useProjects } from '@/lib/queries';

/*
 * Every credential shipLua holds for this studio, and every server service it relies on, with
 * what each one is for and whether it works. Secret values never reach the browser: the API
 * returns names, owners and states only, and keys are stored encrypted, so there is nothing
 * to reveal here even for owners.
 */

const SERVICES: Record<
  ServiceStatusDto['id'],
  { name: string; purpose: string; cost: string; missing: string }
> = {
  roblox_oauth: {
    name: 'Roblox OAuth app',
    purpose: 'Connecting Roblox accounts so shipLua can read experiences, analytics and products.',
    cost: 'Free. Tokens are envelope-encrypted with the key service. Until Roblox finishes app review the OAuth app stays in a 10-user private beta (Pending Roblox approval on /security).',
    missing: 'Set ROBLOX_OAUTH_CLIENT_ID and ROBLOX_OAUTH_CLIENT_SECRET on the API.',
  },
  roblox_sign_in: {
    name: 'Sign in with Roblox',
    purpose: 'Lets people sign in with their Roblox account. Uses the same OAuth app.',
    cost: 'Free.',
    missing: 'Turned off with ROBLOX_SIGN_IN=false.',
  },
  key_service: {
    name: 'Key service',
    purpose: 'Encrypts stored Roblox tokens, API keys and two-step sign-in secrets.',
    cost: 'Free (your own keys in SHIPLUA_KMS_KEYS).',
    missing: 'Without it, Roblox connections and two-step sign-in are off.',
  },
  email: {
    name: 'Email delivery (SMTP)',
    purpose: 'Email confirmation links, password resets and team invitations.',
    cost: 'Free tiers work: a Gmail app password (about 500 a day) or Brevo (300 a day).',
    missing: 'Set SMTP_URL and MAIL_FROM on the API. Until then no account email is sent.',
  },
  ai: {
    name: 'Hosted AI (Anthropic API)',
    purpose: 'The Agent, AI plans, reviews and Studio fix suggestions.',
    cost: 'Paid per use, billed by Anthropic to the shipLua account. Studios pay with credits.',
    missing: 'Set ANTHROPIC_API_KEY. Coding agents connected through MCP still work without it.',
  },
  ai_metering: {
    name: 'AI usage limits',
    purpose: 'Holds and charges studio credits for each AI job, so plans’ limits apply.',
    cost: 'No cost.',
    missing: 'AI_METERING is off: no studio’s AI use is limited.',
  },
  payments: {
    name: 'Payments (Stripe)',
    purpose: 'Plan subscriptions, 7-day trials and credit packs.',
    cost: 'No monthly fee; Stripe takes a fee per payment. Test mode charges nothing.',
    missing: 'Off: the billing page says payments aren’t available.',
  },
  payments_webhook: {
    name: 'Stripe webhook',
    purpose: 'Tells shipLua when a payment or trial changes so plans update.',
    cost: 'Free.',
    missing: 'Set STRIPE_WEBHOOK_SECRET, or paid plans won’t update after checkout.',
  },
  market: {
    name: 'Market data',
    purpose: 'Public numbers for trending Roblox games on the Market page.',
    cost: 'Free (Roblox’s public endpoints).',
    missing: 'MARKET_SOURCE is off.',
  },
};

const STATE_LABEL: Record<
  ServiceStatusDto['state'],
  { label: string; tone: 'ok' | 'warn' | 'danger' | 'idle' }
> = {
  configured: { label: 'Configured', tone: 'ok' },
  missing: { label: 'Missing', tone: 'danger' },
  demo: { label: 'Demo data', tone: 'warn' },
  off: { label: 'Off', tone: 'idle' },
};

/** Things that need no server setup, so people know they don't need a subscription. */
const NO_SETUP: { name: string; detail: string }[] = [
  {
    name: 'shipLua SDK in your game',
    detail:
      'Free. Needs HttpService turned on in the experience. Works for group games when you can’t get Roblox analytics access.',
  },
  {
    name: 'Studio plugin',
    detail:
      'Free. Install it from Settings; it signs in with a code and asks Studio for HTTP access.',
  },
  {
    name: 'MCP for coding agents',
    detail:
      'Free on shipLua’s side. The agent itself (Claude Code, Codex, Cursor) uses your own subscription to that tool.',
  },
  {
    name: 'Open Cloud API keys',
    detail:
      'Free, created in Creator Hub. Group API keys can’t read analytics; use the SDK or the group owner’s Roblox account.',
  },
];

export default function CredentialsPage() {
  const { org, can, href } = useOrg();
  const allowed = can('connection.read');
  const status = useQuery({
    queryKey: ['orgs', org.id, 'integrations', 'status'],
    queryFn: () => apiFetch<IntegrationStatusDto>(`/orgs/${org.id}/integrations/status`),
    enabled: allowed,
  });
  const connections = useConnections(org.id);
  const projects = useProjects(org.id);
  const tokens = useQuery({
    queryKey: ['orgs', org.id, 'agent-tokens'],
    queryFn: () => apiFetch<AgentTokenListDto>(`/orgs/${org.id}/agent-tokens`),
    enabled: allowed,
  });
  const projectName = new Map((projects.data ?? []).map((p) => [p.id, p.name]));

  return (
    <>
      <PageHeader
        title="Credentials"
        crumbs={[{ label: 'Integrations', href: href('/integrations') }]}
        description={
          <>
            Every key and connection shipLua holds for this studio, which experiences use it, and
            whether it works. Secret values are stored encrypted and are never sent to your browser
            or written to logs. <LearnMore href="/docs/integrations" />
          </>
        }
      />
      <PageBody className="space-y-6">
        {!allowed ? (
          <AccessState reason="role" action="view credentials" />
        ) : (
          <>
            <Panel
              title="Roblox credentials"
              description="Roblox accounts and Open Cloud API keys this studio reads data with."
              bodyClassName="p-0"
            >
              {connections.isPending ? (
                <LoadingState />
              ) : connections.isError ? (
                <ErrorState title="Couldn’t load connections">
                  {errorMessage(connections.error)}
                </ErrorState>
              ) : (
                <CredentialTable
                  items={connections.data.items.filter((c) => c.status !== 'REVOKED')}
                  projectName={projectName}
                />
              )}
            </Panel>

            <Panel
              title="AI tool tokens"
              description="Tokens your coding agents use to reach this studio over MCP. Shown once when created."
              bodyClassName="p-0"
            >
              {tokens.isPending ? (
                <LoadingState />
              ) : tokens.isError ? (
                <ErrorState title="Couldn’t load tokens">{errorMessage(tokens.error)}</ErrorState>
              ) : tokens.data.items.filter((t) => t.status === 'ACTIVE').length === 0 ? (
                <EmptyState icon={KeyRound} title="No active tokens" className="m-4">
                  Create one on the Agent page when you connect Claude Code, Codex or Cursor.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {tokens.data.items
                    .filter((t) => t.status === 'ACTIVE')
                    .map((token) => (
                      <li
                        key={token.id}
                        className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-fg">{token.label}</p>
                          <p className="text-xs text-fg-3">
                            <MaskedSecret /> · {token.scope.toLowerCase().replaceAll('_', ' ')} ·{' '}
                            {token.lastUsedAt ? `used ${timeAgo(token.lastUsedAt)}` : 'never used'}{' '}
                            · expires {formatDate(token.expiresAt)}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs text-fg-2">
                          <StatusDot tone={token.lastRejectedAt ? 'warn' : 'ok'} />
                          {token.lastRejectedAt ? 'An old copy is still being sent' : 'Active'}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </Panel>

            <Panel
              title="shipLua services"
              description="Server-side services this studio relies on. Only the shipLua team can change these."
              bodyClassName="p-0"
            >
              {status.isPending ? (
                <LoadingState />
              ) : status.isError ? (
                <ErrorState title="Couldn’t load service status">
                  {errorMessage(status.error)}
                </ErrorState>
              ) : (
                <ul className="divide-y divide-line">
                  {status.data.services.map((service) => {
                    const info = SERVICES[service.id];
                    const state = STATE_LABEL[service.state];
                    return (
                      <li
                        key={service.id}
                        className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-fg">
                            {info.name}
                            {service.detail ? <Tag className="ml-2">{service.detail}</Tag> : null}
                          </p>
                          <p className="text-xs text-fg-2">{info.purpose}</p>
                          <p className="mt-0.5 text-xs text-fg-3">
                            {service.state === 'missing' || service.state === 'off'
                              ? info.missing
                              : info.cost}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-fg-2">
                          <StatusDot tone={state.tone} />
                          {state.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="No setup or subscription needed" bodyClassName="p-0">
              <ul className="divide-y divide-line">
                {NO_SETUP.map((item) => (
                  <li key={item.name} className="px-4 py-3">
                    <p className="text-sm text-fg">{item.name}</p>
                    <p className="text-xs text-fg-3">{item.detail}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          </>
        )}
      </PageBody>
    </>
  );
}

function MaskedSecret() {
  return (
    <span
      className="inline-flex items-center gap-1 font-mono"
      title="Stored encrypted; never shown"
    >
      <Lock className="size-3" aria-hidden />
      ••••••••
    </span>
  );
}

function CredentialTable({
  items,
  projectName,
}: {
  items: ConnectionDto[];
  projectName: Map<string, string>;
}) {
  const { href } = useOrg();
  if (items.length === 0) {
    return (
      <EmptyState icon={KeyRound} title="No Roblox credentials yet" className="m-4">
        Connect a Roblox account or add an Open Cloud key on{' '}
        <Link href={href('/integrations')} className="underline underline-offset-4">
          Integrations
        </Link>
        .
      </EmptyState>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((c) => {
        const used = c.projectIds.map((id) => projectName.get(id)).filter(Boolean) as string[];
        return (
          <li key={c.id} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm text-fg">
                {c.label}
                <Tag>{methodLabel(c.method)}</Tag>
                {c.isMock ? <Tag>Demo data</Tag> : null}
              </p>
              <p className="mt-0.5 text-xs text-fg-3">
                <MaskedSecret />
                {' · '}
                {used.length ? `Used by ${used.join(', ')}` : 'Not used by any experience'}
                {' · '}
                {c.lastVerifiedAt ? `checked ${timeAgo(c.lastVerifiedAt)}` : 'not checked yet'}
                {c.expiresAt ? ` · expires ${formatDate(c.expiresAt)}` : ''}
              </p>
              {c.lastError ? <p className="mt-1 text-xs text-danger">{c.lastError}</p> : null}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <ConnectionStatus status={c.status} />
              <Link
                href={href('/integrations')}
                className="text-xs text-fg-2 underline underline-offset-4 hover:text-fg"
              >
                Manage
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
