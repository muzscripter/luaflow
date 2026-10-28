# Company setup (Florida, USA)

A checklist for forming shipLua as a Florida business. Fees were checked against the Florida
Division of Corporations (Sunbiz) on 27 October 2026. This is preparation, not legal or tax advice:
have an accountant confirm the tax points before taking payments. Nothing here has been filed.

## Recommended structure

A **single-member Florida LLC named "shipLua LLC"**. It separates the business from you personally,
is cheap to keep, and by default is taxed as a pass-through (profit is reported on your own federal
return; Florida has no personal income tax). Naming the LLC "shipLua" avoids having to register a
separate fictitious name.

Note: Stripe requires the person who opens and represents the account to be at least 18. If that is
not you yet, a parent or guardian would need to be the account representative.

## Steps and costs

| #   | Step                                                                                                                                                  | Where                                                  | Cost                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 1   | Check the name "shipLua" is free in Florida                                                                                                           | Sunbiz name search (sunbiz.org)                        | Free                                                                                          |
| 2   | File Articles of Organization online, naming a registered agent with a Florida street address (you can be your own agent; the address becomes public) | dos.fl.gov/sunbiz, "Florida Limited Liability Company" | **$125** ($100 filing + $25 registered agent designation); certificate of status optional, $5 |
| 3   | Get an EIN                                                                                                                                            | irs.gov (apply online)                                 | **Free** (never pay a third-party site for this)                                              |
| 4   | Write a simple operating agreement, including that the LLC owns all shipLua code, designs and the name                                                | Not filed; keep it with your records                   | Free with a template, more with a lawyer                                                      |
| 5   | Open a business bank account in the LLC's name (needs the filed articles and the EIN)                                                                 | Any bank                                               | Usually free                                                                                  |
| 6   | Local business tax receipt from your county or city, if your location requires one for home-based businesses                                          | Your county tax collector                              | Varies, usually small                                                                         |
| 7   | Open Stripe in the LLC's name with the EIN and the business bank account                                                                              | stripe.com                                             | No monthly fee; per-payment fees                                                              |
| 8   | Bookkeeping from day one (separate account, keep receipts for hosting, domain, AI)                                                                    | Any tool or a spreadsheet                              | Free to low                                                                                   |

## Every year

- **Annual report** on Sunbiz between **1 January and 1 May**: **$138.75**. After 1 May there is a
  **$400 late fee** that Sunbiz does not waive, and an LLC that never files is administratively
  dissolved. Put a reminder in your calendar for early January.
- Federal taxes on the LLC's profit through your own return (pass-through), unless you later choose
  to have the LLC taxed as a corporation.

## Sales tax on subscriptions

- **Florida:** the Department of Revenue has advised (Technical Assistance Advisement 16A-014) that
  remotely accessed software and cloud services are generally **not taxable** when no tangible
  property is delivered. Practitioner sources mostly agree, but one disagrees, so confirm with an
  accountant.
- **Other states:** some states do tax SaaS, and you may owe tax there once sales to customers in
  that state pass their thresholds. Stripe Tax can track where customers are and when thresholds are
  reached. Decide with an accountant before charging US customers in volume.

## Federal beneficial ownership reporting

FinCEN's March 2025 rule removed the beneficial ownership (BOI) reporting requirement for companies
formed in the United States. Check fincen.gov for the current status when you file, as this rule
has changed several times.

## Trademark

The domains are unregistered, but that says nothing about trademarks. Search the USPTO database for
"shipLua" and similar names in software classes before investing in branding. Filing a federal
trademark costs per class and is optional at the start; the state of Florida also offers a cheaper
state-only registration.

## What only you can do

File the articles, apply for the EIN, sign the operating agreement, open the bank account and open
Stripe. The assistant will not file or pay for anything.
