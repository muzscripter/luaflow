# Founder setup

Everything only the owner can do: accounts, purchases, legal steps and approvals. Code work is
tracked in [LAUNCH_READINESS.md](LAUNCH_READINESS.md). Nothing on this page has been done for you
unless it says so.

## First, one question

**Which country (and state, if in the US) will the business be registered in?** Company type,
registration, tax and the right to sell subscriptions all depend on it. The company section below
stays generic until that is answered.

## In order

| #   | Step                                                                                                                                         | Cost                                            | Status                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------- |
| 1   | Two-factor authentication (passkey or authenticator app) on GitHub, Render, Roblox, Google and the AI provider; store recovery codes offline | Free                                            | To do                                         |
| 2   | Buy `shiplua.com` (Cloudflare Registrar sells at cost)                                                                                       | Registry price, about the usual .com yearly fee | Not registered as of 27 Oct 2026              |
| 3   | Move the site to the domain ([DEPLOYMENT_SETUP.md](DEPLOYMENT_SETUP.md))                                                                     | Free                                            | Waiting on 2                                  |
| 4   | Business email on the domain (see below)                                                                                                     | Free to low                                     | Waiting on 2                                  |
| 5   | Turn on GitHub Dependabot alerts; decide on a GitHub organization ([GITHUB_SECURITY.md](GITHUB_SECURITY.md))                                 | Free, or $4 per user per month for Team         | To do                                         |
| 6   | Register the business (see below)                                                                                                            | Depends on jurisdiction                         | Waiting on the question above                 |
| 7   | Business bank account                                                                                                                        | Usually free                                    | Waiting on 6                                  |
| 8   | Stripe account in the business's name and identity verification                                                                              | No monthly fee; per-payment fees                | Waiting on 6 and 7                            |
| 9   | Review the privacy policy and terms with a lawyer before taking payments                                                                     | Varies                                          | Drafts are live at /privacy and /terms        |
| 10  | Approve turning on real billing                                                                                                              |                                                 | Only after Stripe test mode passes every case |

## Email

Recommended, simplest: Cloudflare Email Routing (free) forwards `hello@`, `support@`,
`billing@`, `security@` and `partnerships@` to one inbox you already read. Add a paid mailbox only
when someone else needs to send from those addresses. Transactional email (sign-in codes, invites)
stays on the app's existing SMTP provider; when the domain exists, add its SPF, DKIM and DMARC
records so mail is not marked as spam. Never use the transactional sender for marketing.

## Business registration (generic until the jurisdiction is known)

What you will need in most places: a business name check, a registered address or agent, a tax
number (in the US, an EIN from the IRS, which is free), a business bank account, bookkeeping from
day one, and a written agreement assigning code you and any contractors write to the business.
Sales tax on software subscriptions varies by country and US state; Stripe Tax can calculate it,
but whether you must register is a question for an accountant. Get professional advice before
filing anything.

## Name and brand

A domain being free does not mean the name is free to use. Before spending on branding, search the
trademark database for your country (USPTO for the US, EUIPO for the EU) for "ShipLua" and close
variants in software classes. That search is a first check, not legal clearance.

## Discord and social accounts

Not created. When you are ready:

- **Discord:** channels `welcome`, `announcements`, `changelog`, `help`, `bugs`,
  `feature-requests`, `beta`. Roles: Owner, Staff, Support, Beta Tester, Member. Moderators do not
  get Administrator. Turn on two-factor requirement for moderators.
- **Handles:** try `shiplua` everywhere (X, YouTube, TikTok, GitHub organization) and claim them
  on the same day. Check availability yourself; nothing here has been checked.
- Use the business email (not a personal one) as the account email, with two-factor
  authentication, and never share passwords with helpers; add them as members instead.

## Approvals the assistant will always ask for

Buying domains or services, registering a company, filing trademarks, turning on real billing,
charging or refunding customers, changing production DNS, rotating production secrets, sending real
customer email, creating Discord servers, posting on social media, making the repository public or
transferring it, and enabling paid infrastructure.
