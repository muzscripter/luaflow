# Admin operations

`/app/admin` is the ShipLua team's internal area. It is hidden: anyone else gets "not found".

## Who can get in

All three are checked on the server for every request:

1. The account email is listed in `PLATFORM_ADMIN_EMAILS` (comma separated).
2. The email is verified.
3. The current session passed two-step sign-in.

**Production blocker:** two-step sign-in needs encryption keys from a KMS, and production has no
managed KMS adapter yet (`LOCAL_DEV_KMS_KEY` is refused in production). Until that adapter exists,
admin tools can only be used locally or in a staging environment. This is deliberate; do not
relax the two-step requirement.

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

## Actions and their safeguards

| Action                                      | Safeguard                                                     | Audit action                                           |
| ------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| Grant promotional credits (1 to 100,000)    | Reason + type the studio slug                                 | `admin.credits_granted`                                |
| Put hosted AI on hold / resume for a studio | Reason + type the studio slug; no data touched                | `admin.studio_frozen` / `admin.studio_unfrozen`        |
| Suspend / restore a user                    | Reason; signs them out everywhere; admins cannot be suspended | `admin.user_suspended` / `admin.user_restored`         |
| Pause / resume hosted AI everywhere         | Reason                                                        | `admin.flag_changed`                                   |
| Create / turn off a beta code               | Reason is the label                                           | `admin.beta_code_created` / `admin.beta_code_disabled` |

There are no refunds, deletions or plan changes in admin. Refunds are done in the Stripe
dashboard; the webhook then removes the unused credits.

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
