# Email and notifications

## What exists

| Email                                                   | When                                                                                        | Status                                                     |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Confirm email, password reset, invitation, contact form | Account flows                                                                               | Live (needs `SMTP_URL`)                                    |
| New sign-in alert                                       | Sign-in from a device and network not seen for 90 days (not the first sign-in; max 3 a day) | Live (needs `SMTP_URL`)                                    |
| Payment failed                                          | `invoice.payment_failed` (first failure only)                                               | Built, off by default                                      |
| Trial ending                                            | `customer.subscription.trial_will_end` (3 days before)                                      | Built, off by default                                      |
| Subscription ended                                      | `customer.subscription.deleted`                                                             | Built, off by default                                      |
| Hosted AI on hold                                       | `charge.dispute.created`                                                                    | Built, off by default                                      |
| Low credits                                             | —                                                                                           | Template only; not sent yet (needs a once-per-period rule) |

Billing emails go only to verified studio owners and are sent after the payment change has been
saved; a failed email never fails the webhook. They are switched on with `BILLING_EMAILS=true`,
which the owner sets only after approving real customer email. Templates are in
`packages/mailer/src/templates.ts` and never say data will be deleted, because it is not.

## Sending mail in production

Production needs an SMTP provider and a sending domain:

1. Buy the domain (planned: `shiplua.com`).
2. Pick a transactional email provider with SMTP (for example Resend, Postmark, Amazon SES or
   Mailgun; check their current free tiers and prices).
3. Add the provider's DNS records: SPF, DKIM, and a DMARC record (start with `p=none`, move to
   `quarantine` once reports are clean).
4. Set `SMTP_URL` and `MAIL_FROM` (for example `shipLua <hello@shiplua.com>`) in Render.
5. Send a test from the staging site before turning on `BILLING_EMAILS`.

For a support inbox, a forwarding service or Google Workspace / Zoho Mail on the same domain is
enough at beta scale.

## Not built

Marketing email, newsletters, in-app notification centre, Discord or Slack alerts, receipts
(Stripe sends receipts itself when enabled in the Stripe dashboard).
