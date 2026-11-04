import { spawn } from 'node:child_process';
import { hostname, platform } from 'node:os';
import type { CliIdentityDto, CliLoginClaim, CliLoginStarted } from '@luaflow/contracts';
import type { CliConfig } from './config.js';
import { forgetLogin, readLogin, saveLogin } from './credentials.js';
import { say, warn } from './output.js';
import { CLI_VERSION } from './version.js';

type Fetch = typeof fetch;

export interface LoginDeps {
  fetcher?: Fetch;
  /** Opens the link in a browser; false when it couldn't. */
  openBrowser?: (url: string) => boolean;
  sleep?: (ms: number) => Promise<void>;
}

function osName(): 'windows' | 'macos' | 'linux' | 'other' {
  const name = platform();
  return name === 'win32'
    ? 'windows'
    : name === 'darwin'
      ? 'macos'
      : name === 'linux'
        ? 'linux'
        : 'other';
}

/** Best effort; the link is printed either way. */
export function openInBrowser(url: string): boolean {
  if (!/^https?:\/\//.test(url)) return false;
  const name = platform();
  const [command, args] =
    name === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : name === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    child.on('error', () => undefined);
    child.unref();
    return true;
  } catch {
    return false;
  }
}

async function post<T>(fetcher: Fetch, url: string, body: unknown): Promise<T> {
  const response = await fetcher(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'user-agent': `shiplua-cli/${CLI_VERSION}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await response.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!response.ok) {
    throw new Error(json.error?.message ?? `shipLua answered ${response.status}.`);
  }
  return json;
}

/**
 * Signs the CLI in: prints a link and a code, opens the browser, and waits while the person
 * approves it on the website ("Is this you?"). Saves the token and puts it on `config`.
 */
export async function deviceLogin(config: CliConfig, deps: LoginDeps = {}): Promise<boolean> {
  const fetcher = deps.fetcher ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let started: CliLoginStarted;
  try {
    started = await post<CliLoginStarted>(fetcher, `${config.site}/v1/cli/login`, {
      deviceName: hostname().slice(0, 64),
      os: osName(),
      cliVersion: CLI_VERSION,
    });
  } catch (error) {
    warn(`Can't reach ${config.site}: ${(error as Error).message} Check your connection.`);
    return false;
  }
  say('Sign in to shipLua:');
  say(`  ${started.verifyUrl}`);
  say(`  Code: ${started.userCode}  (check it matches on the page)`);
  const browser = process.stdout.isTTY === true && !process.env.SHIPLUA_NO_BROWSER;
  if (browser && (deps.openBrowser ?? openInBrowser)(started.verifyUrl)) {
    say('Opened your browser. Waiting for you to approve…');
  } else {
    say('Open the link in a browser. Waiting for you to approve…');
  }
  const deadline = Date.now() + started.expiresInSeconds * 1000;
  const interval = Math.max(1, started.intervalSeconds) * 1000;
  while (Date.now() < deadline) {
    await sleep(interval);
    let claim: CliLoginClaim;
    try {
      claim = await post<CliLoginClaim>(fetcher, `${config.site}/v1/cli/login/claim`, {
        deviceCode: started.deviceCode,
      });
    } catch {
      // A dropped poll is fine; the next one tries again.
      continue;
    }
    if (claim.status === 'pending') continue;
    if (claim.status === 'denied') {
      warn(
        'Sign-in was turned down on the website. The shipLua CLI is for beta testers and the Pro plan and up; the website says which applies. Run shiplua login to try again.',
      );
      return false;
    }
    if (claim.status === 'expired') break;
    saveLogin(config.home, {
      site: config.site,
      token: claim.token,
      org: claim.identity.org.name,
      user: claim.identity.user.displayName,
    });
    config.token = claim.token;
    config.tokenSource = 'login';
    say(`Signed in as ${claim.identity.user.displayName} in ${claim.identity.org.name}.`);
    return true;
  }
  warn('The code expired. Run shiplua login for a new one.');
  return false;
}

/** `shiplua logout`: revokes the saved token on shipLua and deletes it here. */
export async function logout(config: CliConfig, fetcher: Fetch = fetch): Promise<number> {
  const saved = readLogin(config.home, config.site);
  if (!saved) {
    say(
      config.tokenSource === 'env'
        ? 'Signed in with SHIPLUA_TOKEN. Unset it, or revoke it in Settings › AI tools.'
        : 'Not signed in.',
    );
    return 0;
  }
  let revoked: boolean;
  try {
    const response = await fetcher(`${config.site}/v1/cli/logout`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${saved.token}`,
        'user-agent': `shiplua-cli/${CLI_VERSION}`,
      },
      signal: AbortSignal.timeout(20_000),
    });
    // 401: the token was already revoked or expired, so there is nothing left to revoke.
    revoked = response.ok || response.status === 401;
  } catch {
    revoked = false;
  }
  if (!revoked) {
    warn(
      'shipLua could not revoke the token; it is removed here. Revoke it in Settings › AI tools.',
    );
  }
  forgetLogin(config.home);
  say('Signed out.');
  return 0;
}

/** `shiplua whoami`. */
export async function whoami(config: CliConfig, fetcher: Fetch = fetch): Promise<number> {
  if (!config.token) {
    say('Not signed in. Run shiplua login.');
    return 1;
  }
  const response = await fetcher(`${config.site}/v1/cli/me`, {
    headers: {
      authorization: `Bearer ${config.token}`,
      accept: 'application/json',
      'user-agent': `shiplua-cli/${CLI_VERSION}`,
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 401) {
    say('Your sign-in has ended. Run shiplua login.');
    return 1;
  }
  if (!response.ok) {
    warn(`shipLua answered ${response.status}.`);
    return 1;
  }
  const me = (await response.json()) as CliIdentityDto;
  say(
    `${me.user.displayName} in ${me.org.name} (${config.tokenSource === 'env' ? 'SHIPLUA_TOKEN' : me.label})`,
  );
  return 0;
}
