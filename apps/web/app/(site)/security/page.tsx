import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Security',
  description: 'How LuaFlow protects your account, your workspace and your game source.',
};

const CONTROLS: { area: string; items: [string, string, 'live' | 'building'][] }[] = [
  {
    area: 'Accounts',
    items: [
      [
        'Password storage',
        'Argon2id with memory-hard parameters. Plain passwords are never stored or logged.',
        'live',
      ],
      [
        'Brute-force protection',
        'Per-account lockout after repeated failures and per-IP rate limits on sign-in.',
        'live',
      ],
      [
        'Sessions',
        'Random 256-bit tokens in HttpOnly, SameSite cookies. Only a hash is stored, so a database leak cannot be replayed.',
        'live',
      ],
      [
        'Cross-site request forgery',
        'Every change needs an allow-listed origin, a JSON body and a session-bound token.',
        'live',
      ],
      [
        'Two-factor authentication',
        'Authenticator-app (TOTP) codes with one-time recovery codes, the secret encrypted at rest. Built and tested; it switches on once the managed key service is connected.',
        'building',
      ],
    ],
  },
  {
    area: 'Workspaces',
    items: [
      [
        'Isolation',
        'Every query is scoped to your workspace in code, and PostgreSQL row-level security enforces it again in the database.',
        'live',
      ],
      [
        'Roles',
        'Owner, admin, developer, analyst and viewer. Permissions are checked on the server for every request; the interface never decides.',
        'live',
      ],
      [
        'Activity log',
        'Sign-ins, membership changes, audits and triage decisions are written to a log the application cannot edit or delete.',
        'live',
      ],
    ],
  },
  {
    area: 'Your game',
    items: [
      [
        'Uploads',
        'Analyzed in memory and discarded. We keep the file name, a SHA-256 hash, counts and findings.',
        'live',
      ],
      [
        'Excerpts',
        'Findings include a few lines around each issue. Recognised credentials such as webhook URLs and API tokens are masked.',
        'live',
      ],
      [
        'Untrusted input',
        'Place files are parsed with entity expansion disabled and strict size and depth limits. Scripts are read, never executed.',
        'live',
      ],
      [
        'Roblox access',
        'Official OAuth 2.0 with PKCE and scoped Open Cloud API keys, read-only scopes only. Tokens are envelope-encrypted and bound to their workspace, and deleted on disconnect. Available once Roblox approves the LuaFlow app and the managed key service is connected.',
        'building',
      ],
    ],
  },
];

export default function SecurityPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Security"
        title="Your game is your business. We treat it that way."
        lead="This page describes what LuaFlow does today and what is still being built. If something here is marked as in development, it is not yet available."
      />

      <div className="mt-14 space-y-12">
        {CONTROLS.map((group) => (
          <section key={group.area} aria-labelledby={`sec-${group.area}`}>
            <h2
              id={`sec-${group.area}`}
              className="font-mono text-2xs tracking-[0.14em] text-fg-3 uppercase"
            >
              {group.area}
            </h2>
            <dl className="mt-4 divide-y divide-line border-y border-line">
              {group.items.map(([title, body, state]) => (
                <div
                  key={title}
                  className="grid gap-1 py-4 md:grid-cols-[240px_1fr_120px] md:gap-6"
                >
                  <dt className="text-sm font-medium text-fg">{title}</dt>
                  <dd className="text-sm leading-6 text-fg-2">{body}</dd>
                  <dd className="md:text-right">
                    <span
                      className={
                        state === 'live'
                          ? 'font-mono text-2xs text-ok'
                          : 'font-mono text-2xs text-fg-3'
                      }
                    >
                      {state === 'live' ? '● Live' : '○ In development'}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      <Prose className="mt-16">
        <h2>Roblox credentials</h2>
        <p>
          LuaFlow will never ask for your Roblox password or your <code>.ROBLOSECURITY</code>{' '}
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
          Today LuaFlow is read-only: it audits exports you upload. Future features that can change
          a game will require explicit approval from a person in your workspace for every change,
          and automated agents will never be able to approve their own work or raise their own
          permissions. Prices will never be changed automatically.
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
