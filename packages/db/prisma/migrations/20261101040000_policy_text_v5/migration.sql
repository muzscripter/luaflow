-- Terms of service with the EU/UK "start now" checkout acknowledgement (2026-11-01): a refund within
-- the 14-day withdrawal period covers only the unused part. Data Use text unchanged, re-stored with it. Bodies are generated from packages/contracts/src/legal-documents.ts
-- (scripts/policy-migration-sql.mjs); legal-documents.test.ts fails if this file and that source differ.
-- Publishing a new version makes every member re-accept on their next visit.

INSERT INTO "policy_documents" ("id", "kind", "version", "content_hash", "title", "body", "effective_at") VALUES
(
  '0196a8c0-4000-7000-8000-00000000a007',
  'TERMS',
  '2026-11-01.3',
  'dbc4037dcec70e3078e9bdce5eda11af13a0d18e62b788150cb879a78cd20526',
  'Terms of service',
  $$# Terms of service

Last updated 31 October 2026

The rules for using shipLua during its invite-only beta.

## Agreement

These terms are an agreement between you and the people who run shipLua (see the [privacy policy](/privacy) for who we are). By creating an account or accepting them in the app, you agree to them, to the [Data Use Policy](/data-use), and to the [privacy policy](/privacy). If you use shipLua for a studio or company, you confirm you may agree on its behalf.

## Who can use shipLua

You must be at least 13. If you are under 18, a parent or guardian must agree to these terms with you. Only adults can buy paid plans or credits.

## Beta

shipLua is in an invite-only beta. Features change, some are still being built, and the service may be slow, unavailable or reset. Do not rely on it as the only copy of anything important.

## Your account

- Keep your sign-in details and tokens secret. Tokens for the Studio plugin, the CLI and AI tools act as you; revoke any you no longer use.
- One person per account. A shipLua account can have one Roblox account for sign-in.
- You are responsible for what happens in your account. Tell us at once if you think someone else has access.
- Workspace owners decide who joins and what each role can do.

## Roblox

shipLua is not affiliated with or endorsed by Roblox Corporation. It uses Roblox’s official OAuth and Open Cloud APIs, some of which are in beta; Roblox can change or remove them, and features that depend on them may stop working. You must follow Roblox’s Terms of Use and creator rules for your games. shipLua never asks for your Roblox password or cookie.

## Your content

You keep ownership of your games, scripts, data and everything you put into shipLua. You give us permission to store, process and show it to your workspace, and to send it to the providers listed in the [privacy policy](/privacy) when a feature you use needs it, only to run shipLua for you. If you send us ideas or feedback, we may use them without owing you anything.

Only connect experiences and upload code you have the right to use.

## Player data and the SDK

If you install the shipLua SDK or feedback form in a game, you decide what is collected and you are responsible for following Roblox’s rules and the law towards your players, many of whom are children, including any notice or parental consent the law requires. Do not send names, chat, contact details or other personal information in events or properties. We process player data only on your behalf and on your instructions, under the processing terms in the [Data Use Policy](/data-use), which form part of these terms.

## AI features

- AI answers, plans and code suggestions can be wrong. Check them before you rely on them; you are responsible for what you ship.
- AI in shipLua proposes changes; a person approves them. If you choose an approval mode that applies changes automatically, you accept those changes as your own. Anything that touches purchases always waits for a person.
- If you use your own Anthropic key or your own AI tool, your agreement with that provider also applies, and you pay them directly.
- Do not use AI features to make harmful content or anything Anthropic’s usage policies forbid.

## Plans, credits and payment

The Individual plan is free. Paid plans may not be open to everyone yet; when you buy one, these rules apply:

- Paid plans are billed monthly in US dollars through Stripe and renew until you cancel. Cancel from **Plan and billing**; the plan stays until the end of the period you paid for.
- Each studio can try one paid plan free for 7 days, once. A card is needed to start it. Cancel before day 7 and nothing is charged.
- Included credits reset each month. Purchased credit packs last 365 days. Promotional credits (beta codes, referrals, gifts) expire after 90 days. Credits have no cash value and cannot be transferred or sold.
- Payments are not refundable except where the law requires it or we decide to refund. A refund removes the credits left from that purchase.
- If you are a consumer in the EU or UK, you can withdraw from a purchase within 14 days. At a plan or credits checkout you ask us to start straight away and acknowledge that, if you then withdraw within those 14 days, the refund covers only the part you have not used. We record that request with the checkout. A gift purchase keeps the full 14-day refund while the gift is unredeemed.
- If a renewal fails, you keep the plan for 7 days, then the studio moves to the free plan. Nothing is deleted because of a payment problem.
- We will tell you at least 30 days before a price change affects you. Prices do not include taxes that may apply.

## Acceptable use

- Do not attack, overload, probe or try to get around the security, limits or credit system of the service.
- Do not access or try to access another studio’s workspace, or scrape the service.
- Do not upload malware or content you have no right to share.
- Do not resell shipLua or share an account to get around plan limits.
- Do not use shipLua to break Roblox’s rules or the law, or to build mechanics that trick players, especially children, into spending.

## Copyright complaints

If you believe something stored in shipLua infringes your copyright, email [support@shiplua.com](mailto:support@shiplua.com) with: your contact details, the work you own, where the material is in shipLua, a statement that you believe in good faith the use is not authorised, a statement that your notice is accurate and that you are the owner or authorised to act for them, and your signature. We review each notice, remove or disable material that infringes, and tell the person who added it, who can reply if they think we made a mistake. We may close the accounts of people who repeatedly infringe.

## Suspension and ending

You can stop using shipLua and delete your account at any time in Settings. We may suspend or close accounts that break these terms or put the service or other people at risk, and we will tell you why unless the law or safety stops us. If we shut shipLua down, we will give at least 30 days’ notice so you can ask us for a copy of your data.

## No warranty

shipLua is provided "as is" and "as available". Analytics can be delayed, estimated or incomplete (Roblox marks some numbers as projected or not statistically significant), and checks cannot find every problem. To the extent the law allows, we make no promises that the service is accurate, uninterrupted or fit for a particular purpose.

## Limits on liability

To the extent the law allows, we are not liable for indirect or consequential losses, such as lost revenue, players or data, and our total liability for any claim is limited to the greater of what you paid us in the 12 months before the claim or US$50. Some places do not allow these limits, so they may not apply to you.

You agree to cover claims brought against us by others because of your content, your games or your breach of these terms, to the extent the law allows.

## Law

These terms are governed by the laws of the State of Florida and the United States. Disputes go to the courts in Florida, unless the law where you live gives you the right to bring them locally.

## General

- These terms, the Data Use Policy and the policies they link to are the whole agreement between you and us about shipLua.
- If a court finds part of these terms unenforceable, the rest still applies.
- If we do not enforce a term straight away, we can still enforce it later.
- We may transfer these terms to a company we form to run shipLua, or to a buyer of shipLua, who must keep them. You may not transfer them without our agreement.
- Sections that by their nature should last after your account ends, such as payment, your content licence for feedback, no warranty, limits on liability and law, keep applying.
- We are not responsible for delays or failures caused by events outside our reasonable control, such as outages at Roblox or our providers.

## Changes to these terms

When these terms or the Data Use Policy change, we publish a new version with a new date, and you are asked to accept it the next time you use shipLua. Each acceptance is recorded with the version, the time and a hash of your IP address. If you do not agree, stop using shipLua and delete your account.

## Contact

Questions about these terms: email [support@shiplua.com](mailto:support@shiplua.com) or use the [contact page](/contact). Billing: [billing@shiplua.com](mailto:billing@shiplua.com).
$$,
  TIMESTAMPTZ '2026-11-01 03:00:00+00'
),
(
  '0196a8c0-4000-7000-8000-00000000a008',
  'DATA_USE',
  '2026-11-01.3',
  '966f9e37f508a80b4e9f0d86253d11a8ce8287c7f2f14e5d85f1b9fe9ad9c2e5',
  'Data Use Policy',
  $$# Data Use Policy

Last updated 31 October 2026

The promises shipLua makes about how it uses your studio’s data, your players’ data and AI.

## What this covers

This policy sets out how shipLua uses the data you and your games give it. You accept it with the [terms of service](/terms). The [privacy policy](/privacy) lists everything we collect and how long we keep it.

## We use your data to run shipLua for you

Your studio’s data is used to give your workspace its dashboards, checks, alerts, AI answers and plans, billing and support, and to keep the service secure. Members of your workspace see it according to their roles. Workspaces are kept apart in the code and the database.

Our team can look at account and workspace records only to give support you ask for, to investigate abuse or security problems, or when the law requires it. Changes made through admin tools are recorded in the activity log.

## We do not sell it or use it for ads

We do not sell your data, share it for advertising, or show it to other studios. Comparisons with other games use only public Roblox information and Roblox’s own benchmarks.

## Your players’ data

- shipLua processes player data from the SDK and feedback form only for the developer who installed it, to show that developer their analytics.
- Players are pseudonymous: a keyed hash of the Roblox user ID that differs per experience. Raw Roblox IDs and names are not stored.
- While a workspace is open, raw events are deleted after 90 days and player feedback after 30 days by default, or on the schedule the developer sets (7 to 365 days).
- We never use player data for advertising, to profile individual players, or for any other customer.

## Processing terms for player data

For player data, the developer who installs the SDK or feedback form controls the data and shipLua processes it for them. Where data protection law (such as the GDPR or UK GDPR) needs a processing agreement, these commitments are that agreement:

- We process player data only to provide shipLua to the developer, following the settings they choose, unless the law requires otherwise (we will tell them if it does, unless the law forbids it).
- Only people who need it to run shipLua can access it, and they are bound to keep it confidential.
- We protect it with the measures in the [privacy policy](/privacy): encryption in transit, per-experience pseudonymous keys, workspace separation and access logging.
- Our sub-processors are Render (hosting, United States) and, only for features the developer uses, Anthropic (AI). We update the list on this page before adding or replacing one, and developers can object by stopping use of the SDK.
- We help developers answer players’ requests to see or delete their data, and with security or impact assessments where needed.
- We tell the developer without undue delay if we learn of a breach affecting their players’ data.
- When the developer asks us at [support@shiplua.com](mailto:support@shiplua.com), we delete its player data within 30 days, except copies in short-lived backups. Removing an experience or closing a workspace hides the data but does not erase it yet. While a workspace is open, raw events expire after 90 days.
- We give developers the information needed to show these commitments are met and answer reasonable questions about them.
- Transfers to the United States are covered by the safeguards described in the [privacy policy](/privacy).

## Scripts and place files

Uploaded place files and scripts sent from the Studio plugin are read in memory and not kept; only the findings and short masked excerpts are saved, plus, for AI fix suggestions, each proposed edit with the original lines it replaces. Scripts sent for AI review or fix suggestions are encrypted until the job runs and erased when it ends.

## AI

- AI features send only the request and the studio data needed to answer it to Anthropic, which processes it for us. Under Anthropic’s commercial terms, API data is not used to train its models by default.
- shipLua never adds your password, your Roblox connection tokens, the API keys you give us or payment details to prompts. Questions you type and scripts you send go as written, after common credential formats are masked in scripts, so keep secrets out of what you send.
- We do not train AI models on your data.
- With your own Anthropic key in Studio, the key and the conversation go straight to Anthropic and never reach shipLua.
- AI proposes; people approve. AI never changes your game or your Roblox settings without the approval mode you chose.

## AI improvement (optional, off by default)

Separately from accepting this policy, you can turn on AI improvement in Settings. If you do, shipLua may keep your AI investigations (question, tools used, answer, your feedback and what you decided) to improve its own prompts, examples and search. Player data is not included. Capture is not running yet; if you turn it on now, it applies once it ships. You can turn it off at any time: new capture stops, and captures we still hold are removed when you opt out or delete your account. Improvements already made from earlier captures cannot be undone.

## Deletion

You can delete your account in Settings, and developers control how long player data is kept. Activity log entries and acceptance records are kept as security and legal records. Details are in the [privacy policy](/privacy).

## Contact

Questions about how we use data: email [support@shiplua.com](mailto:support@shiplua.com) or use the [contact page](/contact).
$$,
  TIMESTAMPTZ '2026-11-01 03:00:00+00'
);
