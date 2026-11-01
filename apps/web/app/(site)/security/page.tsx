import type { Metadata } from 'next';
import type { PublicSecurityControls, SecurityControlState } from '@luaflow/contracts';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';
import { getPublicSecurityControls } from '@/lib/security-controls';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('security');

export const revalidate = 60;

type Badge = 'live' | 'pending' | 'building';

const CONTROLS: {
  area: string;
  items: {
    title: string;
    body: string;
    /** Static when not driven by the key service / Roblox review. */
    state?: Badge;
    /** Maps a public API control onto this row. */
    from?: keyof Pick<PublicSecurityControls, 'twoFactor' | 'robloxAccess'>;
  }[];
}[] = [
  {
    area: 'Accounts',
    items: [
      {
        title: 'Password storage',
        body: 'Argon2id with memory-hard parameters. Plain passwords are never stored or logged.',
        state: 'live',
      },
      {
        title: 'Brute-force protection',
        body: 'Per-account lockout after repeated failures and per-IP rate limits on sign-in.',
        state: 'live',
      },
      {
        title: 'Sessions',
        body: 'Random 256-bit tokens in HttpOnly, SameSite cookies. Only a hash is stored, so a database leak cannot be replayed.',
        state: 'live',
      },
      {
        title: 'Cross-site request forgery',
        body: 'Every change needs an allow-listed origin, a JSON body and a session-bound token.',
        state: 'live',
      },
      {
        title: 'Two-factor authentication',
        body: 'Authenticator-app (TOTP) codes with one-time recovery codes. The secret is envelope-encrypted at rest with a key held outside the database. Required for workspace owners and admins.',
        from: 'twoFactor',
      },
    ],
  },
  {
    area: 'Workspaces',
    items: [
      {
        title: 'Isolation',
        body: 'Every query is scoped to your workspace in code, and PostgreSQL row-level security enforces it again in the database.',
        state: 'live',
      },
      {
        title: 'Roles',
        body: 'Owner, admin, developer, analyst and viewer. Permissions are checked on the server for every request; the interface never decides.',
        state: 'live',
      },
      {
        title: 'Activity log',
        body: 'Sign-ins, membership changes, code reviews and triage decisions are written to a log the application cannot edit or delete.',
        state: 'live',
      },
    ],
  },
  {
    area: 'Your game',
    items: [
      {
        title: 'Scripts from Studio',
        body: 'Code reviews read the scripts the shipLua plugin sends from Studio, in memory, then discard them. We keep a SHA-256 hash, counts and findings. There is no place-file upload.',
        state: 'live',
      },
      {
        title: 'Excerpts',
        body: 'Findings include a few lines around each issue. Recognised credentials such as webhook URLs and API tokens are masked.',
        state: 'live',
      },
      {
        title: 'Untrusted input',
        body: 'Snapshots from Studio are checked against a strict schema with size limits. Scripts are read, never executed.',
        state: 'live',
      },
      {
        title: 'Roblox access',
        body: 'Official OAuth 2.0 with PKCE and scoped Open Cloud API keys, read-only scopes only. Tokens are envelope-encrypted and bound to their workspace, and deleted on disconnect. Uses the same key service as two-factor authentication.',
        from: 'robloxAccess',
      },
    ],
  },
];

function toBadge(state: SecurityControlState | undefined, fallback: Badge = 'building'): Badge {
  if (state === 'live') return 'live';
  if (state === 'pending_approval') return 'pending';
  if (state === 'unavailable') return 'building';
  return fallback;
}

function badgeLabel(state: Badge): string {
  if (state === 'live') return '● Live';
  if (state === 'pending') return '○ Pending Roblox approval';
  return '○ In development';
}

function badgeClass(state: Badge): string {
  return state === 'live' ? 'font-mono text-2xs text-ok' : 'font-mono text-2xs text-fg-2';
}

function resolveItem(
  item: (typeof CONTROLS)[number]['items'][number],
  controls: PublicSecurityControls | null,
): { title: string; body: string; state: Badge } {
  if (!item.from) {
    return { title: item.title, body: item.body, state: item.state ?? 'building' };
  }
  // If the API is unreachable, prefer the launch defaults: 2FA is shipped; Roblox waits on review.
  const apiState =
    controls?.[item.from] ??
    (item.from === 'twoFactor'
      ? 'live'
      : item.from === 'robloxAccess'
        ? 'pending_approval'
        : undefined);
  let body = item.body;
  if (item.from === 'twoFactor' && apiState === 'unavailable') {
    body =
      'Authenticator-app (TOTP) codes with one-time recovery codes. Built and tested; it switches on once the key service (SHIPLUA_KMS_KEYS) is connected.';
  }
  if (item.from === 'robloxAccess') {
    if (apiState === 'pending_approval') {
      body = `${item.body} Encryption is on; the shipLua OAuth app is still in Roblox’s private beta (10 unique users) until Roblox finishes review.`;
    } else if (apiState === 'unavailable') {
      body = `${item.body} Waiting on the key service before tokens can be stored encrypted.`;
    }
  }
  return { title: item.title, body, state: toBadge(apiState) };
}

export default async function SecurityPage() {
  const controls = await getPublicSecurityControls();

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Security"
        title="Your game is your business. We treat it that way."
        lead="This page describes what shipLua does today and what is still being built. If something here is marked as in development, it is not yet available. Pending Roblox approval means the integration is built and encrypted; Roblox has not finished reviewing the shipLua OAuth app yet."
      />

      <div className="mt-14 space-y-12">
        {CONTROLS.map((group) => (
          <section key={group.area} aria-labelledby={`sec-${group.area}`}>
            <h2 id={`sec-${group.area}`} className="text-2xs font-medium text-fg-2">
              {group.area}
            </h2>
            <dl className="mt-4 divide-y divide-line border-y border-line">
              {group.items.map((raw) => {
                const item = resolveItem(raw, controls);
                return (
                  <div
                    key={item.title}
                    className="grid gap-1 py-4 md:grid-cols-[240px_1fr_180px] md:gap-6"
                  >
                    <dt className="text-sm font-medium text-fg">{item.title}</dt>
                    <dd className="text-sm leading-6 text-fg-2">{item.body}</dd>
                    <dd className="md:text-right">
                      <span className={badgeClass(item.state)}>{badgeLabel(item.state)}</span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}
      </div>

      <Prose className="mt-16">
        <h2>Roblox credentials</h2>
        <p>
          shipLua will never ask for your Roblox password or your <code>.ROBLOSECURITY</code>{' '}
          cookie, and it does not use endpoints that require them. A cookie gives full control of an
          account, including Robux and group funds. Any tool that asks for one should be treated as
          compromised.
        </p>
        <Callout title="If you pasted a cookie somewhere" tone="warn">
          Sign out of all sessions from your Roblox security settings to invalidate it, then change
          your password.
        </Callout>
        <h2>Changes to live games</h2>
        <p>
          Today shipLua’s servers only read your game: code reviews read the scripts the Studio
          plugin sends. Future features that can change a game will require explicit approval from a
          person in your workspace for every change, and all AI agents (shipLua Agents, the MCP, CLI
          and Studio coding agents, and third-party AI tools) will never be able to approve their
          own work or raise their own permissions. Prices will never be changed automatically.
        </p>
        <h2>Reporting a vulnerability</h2>
        <p>
          A dedicated security contact will be published before general availability. Until then,
          please report issues through the address you received with your early-access invitation.
        </p>
        <p>
          More detail on what we store: <Link href="/docs/data-handling">Data handling</Link>.
        </p>
      </Prose>
    </div>
  );
}
