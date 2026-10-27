# Stripe and credits

How ShipLua charges for hosted AI, and how to run payments in Stripe **test mode**. Live
payments stay off until the owner approves production billing (see "Going live").

## Credits

- **1 credit = 1 US cent of AI usage at the provider's list price × the markup** (default 1.5,
  `AI_CREDIT_MARKUP`). The markup covers hosting, retries and payment fees.
- Prices per million tokens live in `packages/billing/src/pricing.ts`. Unknown models are priced
  at the most expensive rate, so a new model is never undercharged.
- Tasks, releases, LiveOps and the MCP server never use credits. Only hosted AI jobs do:
  assistant replies, agent runs, experience-assistant runs and AI script reviews.
- Mock (demo) model runs cost 0 credits.

### Plans (configurable in `packages/billing/src/catalog.ts`)

| Plan       | Price | Included credits / month |
| ---------- | ----- | ------------------------ |
| Free       | $0    | 200                      |
| Creator    | $15   | 1,000                    |
| Studio     | $39   | 3,000                    |
| Studio Pro | $99   | 8,000                    |

Top-up packs: 1,000 credits for $10, 3,000 for $27. Purchased credits are valid 365 days and
never reset monthly. Beta-code and admin credits are "promotional" and expire after 90 days.
Credits are spent in this order: included → promotional → purchased.

Trial: 7 days, capped at 300 credits, card required (`payment_method_collection=always`), one
per studio. There is no automatic top-up.

### How a job is charged (`packages/billing/src/credits.ts`)

1. **Hold.** Before a job starts, in the same database transaction that creates the job, the
   studio's billing row is locked (`SELECT … FOR UPDATE`) and credits are held: 40 for a reply,
   60 for an agent run, 20 for an experience-assistant run, 80 for an AI review. A studio needs
   at least 5 credits to start anything. Concurrent jobs cannot spend the same credits: the row
   lock serializes them (tested with 8 parallel starts).
2. **Settle.** When the job finishes, the measured tokens are priced, the cost is charged from
   the hold and the rest is returned. If a job used more than its hold, the extra is taken if
   available; anything still uncovered is recorded as `shortfall` and never billed later.
3. **Release.** A job that fails before calling the model gets its whole hold back.
4. **Sweep.** The worker returns holds older than 1 hour every maintenance sweep.

Other server-side limits: 3 AI jobs at once per studio (`AI_MAX_CONCURRENT_JOBS`), an optional
monthly spending limit set by the owner, the existing per-studio daily caps, per-person rate
limits on AI and payment routes, and the platform `hosted_ai` emergency stop.

Every change is written to `credit_ledger`, which the application database role can insert into
but never update or delete. `ai_usage_events` records tokens, list cost and credits per job.

## Stripe test mode

The server talks to Stripe over HTTPS without the SDK (`packages/billing/src/stripe.ts`).

1. In Stripe, open a **Sandbox** (or Test mode). Do not activate the account for live payments.
2. Create 3 recurring monthly Prices (Creator $15, Studio $39, Studio Pro $99) and 2 one-time
   Prices ($10 for 1,000 credits, $27 for 3,000). Currency USD; the webhook checks the amount
   paid matches the catalog exactly.
3. Developers → API keys: copy the **secret key** (`sk_test_…`). Never paste it in chat or commit it.
4. Developers → Webhooks → add endpoint `https://<api host>/v1/billing/stripe/webhook` with events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `customer.subscription.trial_will_end`, `invoice.paid`,
   `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`.
   Copy its signing secret (`whsec_…`).
5. Settings → Billing → Customer portal: turn it on (cancel, switch plan between the three
   Prices, update card).
6. Set in Render (the API and the worker share the env group):
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_CREATOR`, `STRIPE_PRICE_STUDIO`,
   `STRIPE_PRICE_STUDIO_PRO`, `STRIPE_PRICE_CREDITS_1000`, `STRIPE_PRICE_CREDITS_3000`.
7. Test with card `4242 4242 4242 4242`. Use `stripe trigger` or the dashboard to send refunds and
   disputes.

Setting these variables does not by itself mean Stripe is configured: the dashboard steps above
are separate and only the owner can do them.

### Rules the code enforces

- Credits and plan changes only come from a **verified webhook** (HMAC-SHA256 over the raw body,
  5-minute tolerance). The checkout return page only says "confirming".
- Each Stripe event is applied once: `stripe_events` is marked processed in the same transaction
  as the credit change. Retries are no-ops.
- Test events are ignored by a live server and vice versa.
- A purchase whose amount or currency does not match the catalog is held as `needs_review`
  (visible in /admin) instead of granting credits.
- Refunds remove what is left of that purchase. Disputes also put hosted AI on hold for the
  studio. Nothing is ever deleted because of a payment problem.
- A failed renewal keeps the plan for a 7-day grace period, then the studio falls back to Free.
- Checkout needs the owner role and a verified email.

## Referrals (`packages/billing/src/referrals.ts`)

Every member can get a referral code (`REF-XXXXXX`) on the Billing page. Rules
(`REFERRAL_RULES` in `packages/billing/src/access.ts`):

- Signing up with a code earns nothing by itself.
- The new person's studio has to make a real payment (a paid invoice above $0 or a credit pack,
  confirmed by the webhook). A $0 trial invoice doesn't count.
- That payment has to stand for **14 days**. If it is refunded or disputed in that time, the
  referral is rejected and nobody gets credits.
- Then the referrer gets **500** promotional credits (in the oldest studio they own) and the new
  studio gets **300**. Both expire after 90 days, like other promotional credits.
- At most **10** rewards per person; after that only the new studio is rewarded. At most 25
  sign-ups per code can be waiting on a payment at once. You can't use your own code.
- Admins can reject a referral before it pays out, or turn a code off.
- The worker pays due referrals during its maintenance sweep. Grants are keyed by referral, so a
  repeated run can't pay twice.

Credits are never given for reviews, ratings or testimonials.

## Going live (owner approval required)

Live keys (`sk_live_…`) are refused at startup unless `STRIPE_ALLOW_LIVE=true`. Before setting it:
activate the Stripe account (as an individual/sole proprietor unless a company exists; you must
be 18+), recreate the 5 Prices in live mode, add the live webhook, have the terms, refund and
privacy pages reviewed, and decide on sales tax (Stripe Tax or an accountant's advice).
