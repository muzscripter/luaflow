# Operating costs

Estimates for planning, not quotes. Check providers' current prices before deciding.

## Fixed

| Item                                       | Monthly   | Notes                                              |
| ------------------------------------------ | --------- | -------------------------------------------------- |
| Render (web, API, worker, Postgres, Redis) | ~$27      | Current setup. Grows with traffic.                 |
| Domain (`shiplua.com`)                     | ~$1       | About $10 to $15 a year.                           |
| Transactional email                        | $0 to $20 | Free tiers usually cover beta volume.              |
| GitHub                                     | $0        | Free plan (no branch protection on private repos). |

## Variable

- **AI:** a credit is priced at list cost × 1.5, so at most two thirds of what a credit is worth
  goes to the AI provider. Individual (free) studios have no shipLua-hosted AI since
  2026-11-01, so they cost no AI; beta testers on Individual do, against their beta credits.
- **Stripe:** about 2.9% + 30¢ per successful card charge (US cards; check Stripe's pricing page).

## Scenarios

Assumptions: 80% Free, 15% Creator, 4% Studio, 1% Studio Pro. Free studios use half their
credits, paid ones 60%. Hosting grows to ~$60 at 500 and ~$110 at 1,000 users (assumed bigger
instances). All numbers monthly, USD, rounded.

| Users | Revenue | AI cost | Stripe fees | Hosting | Left over |
| ----- | ------- | ------- | ----------- | ------- | --------- |
| 50    | 240     | 97      | 10          | 27      | ~106      |
| 100   | 480     | 193     | 20          | 27      | ~240      |
| 500   | 2,400   | 967     | 100         | 60      | ~1,274    |
| 1,000 | 4,800   | 1,933   | 199         | 110     | ~2,557    |

**Worst case** (every studio uses all its credits) at 1,000 users: AI cost about $3,400, still
below revenue, but free studios alone would cost about $1,070. Levers if free usage grows: lower
the free allowance, require a verified email for hosted AI, or tighten daily caps. No revenue,
tax or legal costs are included, and nothing here is an income guarantee.
