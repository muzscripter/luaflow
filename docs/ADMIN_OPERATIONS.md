# Admin operations

`/app/admin` is the shipLua team's internal area. It is hidden: anyone else gets "not found".

## Who can get in

All three are checked on the server for every request:

1. The account email is listed in `PLATFORM_ADMIN_EMAILS` (comma separated).
2. The email is verified.
3. The current session passed two-step sign-in.

Production uses `SHIPLUA_KMS_KEYS` (comma-separated base64 32-byte keys in the `luaflow-shared`
Render group) as the secret key service that encrypts authenticator secrets and Roblox tokens.
`LOCAL_DEV_KMS_KEY` is refused in production. A managed AWS KMS adapter can replace it later
without changing stored envelope formats. Do not relax the two-step requirement.

## What it shows

- **Overview:** accounts, verified, suspended, new this week; studios by plan; hosted AI jobs,
  provider cost and credits; failed agent runs; payment events needing attention.
- **Studios:** search, credits balance, plan. Opening one shows members, billing state, 30-day
  usage by job type and model, and the credit history. It never shows conversations, scripts or
  task contents.
- **Users:** search by email or name, verification and two-step status, suspend or restore.
- **AI and payments:** spend by model, failed agent runs, Stripe events that failed or need
  review, and the emergency stop.
- **Beta codes:** create (shown once, stored hashed), list and turn off.
- **Sign-up access:** turn invite-only on or off, create invites (a link and code, shown once,
  optionally locked to one email), turn invites off, see referrals, reject a referral before it
  pays out, and turn a member's referral code off.
- **A studio's members, subscription and payments:** remove someone from a studio, cancel its
  subscription (at the period end or right away), and refund a payment. Payments are read live
  from Stripe.

## Actions and their safeguards

| Action                                      | Safeguard                                                                                                                                                                                              | Audit action                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Grant promotional credits (1 to 100,000)    | Reason + type the studio slug                                                                                                                                                                          | `admin.credits_granted`                                       |
| Put hosted AI on hold / resume for a studio | Reason + type the studio slug; no data touched                                                                                                                                                         | `admin.studio_frozen` / `admin.studio_unfrozen`               |
| Suspend / restore a user                    | Reason; signs them out everywhere; admins cannot be suspended                                                                                                                                          | `admin.user_suspended` / `admin.user_restored`                |
| Pause / resume hosted AI everywhere         | Reason                                                                                                                                                                                                 | `admin.flag_changed`                                          |
| Create / turn off a beta code               | Reason is the label                                                                                                                                                                                    | `admin.beta_code_created` / `admin.beta_code_disabled`        |
| Remove someone from a studio                | Reason + slug; never the studio's only owner or an admin; owners locked while checked                                                                                                                  | `admin.member_removed`                                        |
| Cancel a subscription                       | Reason + slug; sent to Stripe; the plan changes only when Stripe's webhook confirms                                                                                                                    | `admin.subscription_canceled`                                 |
| Refund a payment                            | Reason + slug; the server re-reads the payment from Stripe, checks it belongs to this studio's customer and that the amount is still refundable; idempotency key per payment and amount; 10 per minute | `admin.payment_refunded`                                      |
| Invite-only on / off                        | Reason                                                                                                                                                                                                 | `admin.invite_only_on` / `admin.invite_only_off`              |
| Create / turn off an invite                 | Label; code shown once, stored hashed                                                                                                                                                                  | `admin.access_invite_created` / `admin.access_invite_revoked` |
| Reject a referral / turn a code off or on   | Reason                                                                                                                                                                                                 | `admin.referral_rejected` / `admin.referral_code_disabled`    |

There are no deletions or plan changes in admin. A refund made here or in the Stripe dashboard
works the same way: Stripe's `charge.refunded` webhook takes back what is left of a refunded
credit pack. Refunds and cancellations only work in test mode until live Stripe keys are
allowed (`STRIPE_ALLOW_LIVE`), which needs the owner's approval.

### Invite-only sign-up

When invite-only is on, a new account (email or Roblox) needs one of:

1. an invite from this page (`INV-XXXX-XXXX`, link `/signup#invite=…`; code is posted in the body),
2. a member's referral code (`REF-XXXXXX`), or
3. a pending studio invitation sent to that email, so studios can still bring in their team.

The check runs inside the sign-up transaction, so a refused sign-up leaves no account behind and
an invite's last use can't be taken twice. Existing accounts are never affected. Nothing is
emailed: share invite links yourself. Known gap: someone joining only through a studio's
shareable invite _link_ (not an emailed invitation) needs an invite code while invite-only is
on.

#### Revoking invites whose code was in a link

Before invite links moved the code into the URL fragment (`/signup#invite=…`), links carried it
in the query string (`/signup?invite=…`), which ends up in server and CDN logs and in Referer
headers. To turn off every invite that could still create an account and was made before a cutoff:

```bash
DATABASE_URL=<owner url> pnpm --filter @luaflow/billing revoke-exposed-invites            # dry run
DATABASE_URL=<owner url> pnpm --filter @luaflow/billing revoke-exposed-invites --apply    # revoke
```

Run it once fragment links are live (PR #106). `--before=<ISO date>` sets the cutoff: the default, now, fits a run straight after that deploy; later, pass the deploy time so newer invites stay on. It prints counts only, never codes, and
writes one `admin.access_invite_revoked` audit row (actor SYSTEM) per invite. Used-up, expired
and already revoked invites are left alone; running it again changes nothing. Send people whose
invite was revoked a new one from this page.

## Database access

Platform reads use `withPlatformAdmin`, a **read-only** transaction that sets
`app.platform_admin=on`. Only the tables with a `platform_admin_read` policy are visible that way
(credit tables, AI usage, agent and job runs). Writes always go through a single studio's tenant
transaction.

## Incident playbook

- **AI costs spiking:** Overview → check provider cost today; AI and payments → spend by model;
  pause hosted AI if needed; find the studio and put it on hold.
- **Card testing or fraud:** put the studio on hold, suspend the user, refund in Stripe.
- **A customer says credits are missing after paying:** AI and payments → payment events; a
  `needs_review` event means the amount did not match the catalog.
