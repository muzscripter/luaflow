# GitHub security

State of `muzscripter/luaflow` as read through the GitHub API on 27 October 2026, and what to change.

## Current state

| Setting                     | Now                             | Note                                                                                                      |
| --------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Owner                       | Personal account `muzscripter`  | One admin, no other collaborators                                                                         |
| Visibility                  | Private                         | Keep private                                                                                              |
| Plan                        | GitHub Free                     | Branch protection and rulesets return 403 on Free private repos                                           |
| Branch protection on `main` | Not available                   | Needs a paid plan (see below)                                                                             |
| Deployed branch             | `ops-combined` (Render)         | `main` is behind; see "Branches"                                                                          |
| Actions default token       | Read only, cannot approve PRs   | Good                                                                                                      |
| Allowed actions             | All                             | Consider "GitHub and verified creators only"                                                              |
| Dependabot updates          | On (npm weekly, Actions weekly) | `.github/dependabot.yml`                                                                                  |
| Dependabot alerts           | Off                             | Turn on (free): Settings > Code security                                                                  |
| Secret scanning (GitHub)    | Not on                          | Push protection for private repos needs GitHub Secret Protection (paid); CI runs gitleaks instead         |
| CI                          | `.github/workflows/ci.yml`      | Format, typecheck, lint, unit and integration tests, build, migration drift check, `pnpm audit`, gitleaks |
| `SECURITY.md`, `CODEOWNERS` | Added in this change            |                                                                                                           |

## Secret audit (done)

The full history of every branch (81 commits) was scanned for Roblox cookies and API keys, AI
provider keys, Stripe keys and webhook secrets, GitHub tokens, Discord webhooks, Google OAuth
secrets, AWS keys, private keys and database URLs with passwords. Every match was a deliberate test
fixture (fake webhooks and keys used to test Guardian's "hard-coded secret" rule) or a template with
`${{ }}` placeholders. No real credential has been committed, no `.env` file has ever been
committed, and `.gitignore` excludes `.env` and `.env.*` except `.env.example`. Nothing needs
rotating. CI keeps scanning every push with gitleaks.

## Fixes made in this change

- CI now runs on pushes to `ops-combined` too, because that is the branch Render deploys.
- The gitleaks job gets `pull-requests: read`. Without it, gitleaks failed on every pull request
  ("Resource not accessible by integration"), which is why the four Dependabot PRs show red.
- `SECURITY.md` (how to report a vulnerability) and `.github/CODEOWNERS` (owner reviews all).

## Recommended changes (owner action)

1. **Turn on Dependabot alerts.** Free. Repository > Settings > Code security > Dependabot alerts.
2. **Decide on branch protection.** On GitHub Free a private repository cannot protect branches.
   Options:
   - Move the repository into a GitHub organization on the Team plan ($4 per user per month for
     the first 12 months, per github.com/pricing) and add a ruleset on the deployed branch:
     require a pull request, require the `verify` and `secret-scan` checks, block force pushes and
     deletion.
   - Or stay on Free and rely on habit plus CI: never force-push the deployed branch.
3. **Organization (optional, recommended before adding developers).** Create a `shiplua` GitHub
   organization, require two-factor authentication for members, then transfer the repository.
   GitHub redirects the old URL after a transfer, but Render's GitHub connection must be
   re-authorised for the new owner. Do this in a quiet moment and redeploy once afterwards.
4. **Restrict third-party Actions** to GitHub and verified creators, and pin actions to a version
   (Dependabot keeps them current).
5. **Two-factor authentication** with a passkey or authenticator app on the owner account, with
   recovery codes stored offline.

## Branches

Render deploys `ops-combined`. `main` stopped receiving changes when the combined branch was
created. Before protecting anything, pick one deployed branch: either point Render at `main` and
merge `ops-combined` into it, or rename the default branch. Until then, CI covers both.

## Production secrets

Production secrets live only in Render (environment groups and per-service variables). CI uses
throwaway local database passwords and no production secret. Pull requests from forks never see
secrets, because the workflow uses no `secrets.*` other than the read-only `GITHUB_TOKEN`.
