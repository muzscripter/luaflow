# Next development session

State at the end of the billing session (branch `billing-foundation`).

## Done and tested

Credit ledger with holds and settlement; metering on agents, conversations, the experience
assistant and AI review; Stripe test-mode checkout, portal and signed webhook (purchases, trials,
renewals, failed payments, refunds, disputes); Billing page; `/app/admin`; per-person rate limits
on AI and payment routes; billing email templates (off by default). Docs: STRIPE_AND_CREDITS,
ADMIN_OPERATIONS, EMAIL_AND_NOTIFICATIONS, OPERATING_COSTS.

## Before merging to the deployed branch

- Metering is **on by default** (`AI_METERING=true`): once deployed, paid studios get their plan's
  credits each month. Individual (`FREE`) has no hosted AI unless it has beta access, with metering
  on or off; `AI_PLAN_TERMS` can turn it back on (`{"FREE":{"hostedAi":true,"monthlyCredits":200}}`).
  Set `AI_METERING=false` in Render first if hosted AI should stay unmetered until payments open,
  or grant credits from admin.
- The migration `20261027050000_billing_credits` must run (Render's pre-deploy migrate does this).
- The AI-workspace branch adds its own migrations; merge order does not matter as long as both
  run, but regenerate Prisma after merging.

## Open work, in order

1. **Managed KMS adapter**: unblocks two-step sign-in in production, and with it `/app/admin`.
2. **Stripe sandbox run-through** with the owner's test keys: real checkout, portal, and
   `stripe trigger` for refunds and disputes against staging.
3. **Low-credit notices** (once per period) and an in-app banner when a job is refused for credits.
4. **Referrals** with anti-abuse rules (verified email, card on file before reward, one reward
   per payer, no self-referral, rewards as promotional credits only). Not built.
5. **BYOK** (studio's own Anthropic key, encrypted with the KMS): not built; depends on item 1.
6. Show the "up to N credits" estimate next to each AI action button.
7. Admin audit-log viewer and CSV export of usage.
8. Sales tax decision before live payments.
