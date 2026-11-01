/**
 * The text of shipLua's legal pages, kept in one place so the page people read and the copy they
 * accept (stored in `policy_documents` with its SHA-256) can never drift apart. Inline syntax is
 * deliberately tiny: `**bold**`, `[label](/path)` and `[label](mailto:…@shiplua.com)`. `legalDocumentMarkdown` renders the stored
 * copy; the web renders the same blocks as HTML.
 *
 * Every statement here should be true of the code today. When behaviour changes, change the text,
 * publish a new version (new migration row, new `SEEDED_POLICY_VERSIONS`) and members re-accept.
 */

export type LegalBlock = { p: string } | { ul: string[] };

export type LegalSection = { heading: string; blocks: LegalBlock[] };

export type LegalDocument = {
  title: string;
  /** Shown under the title, e.g. "Last updated 31 October 2026". */
  updated: string;
  summary: string;
  sections: LegalSection[];
};

const UPDATED = 'Last updated 31 October 2026';

const p = (text: string): LegalBlock => ({ p: text });
const ul = (...items: string[]): LegalBlock => ({ ul: items });

// ─────────────────────────────── Privacy policy ───────────────────────────────

export const PRIVACY_POLICY: LegalDocument = {
  title: 'Privacy policy',
  updated: UPDATED,
  summary:
    'What shipLua collects, why, who processes it for us, how long we keep it, and how to get it deleted.',
  sections: [
    {
      heading: 'Who we are',
      blocks: [
        p(
          'shipLua is an analytics and operations service for Roblox game developers. It is run by its founder, an individual based in Florida, United States. No company has been formed yet. "We" and "us" in this policy mean the people who run shipLua.',
        ),
        p(
          'shipLua is not made, endorsed or run by Roblox Corporation. You can reach us at [support@shiplua.com](mailto:support@shiplua.com) or through the [contact page](/contact).',
        ),
      ],
    },
    {
      heading: 'What we collect',
      blocks: [
        ul(
          '**Your account:** email address, display name, an optional username, and the answers you give during setup (such as your role). If you use a password we store only an Argon2id hash of it. If you use a passkey we store its public key. Two-step secrets are encrypted, and recovery codes are hashed.',
          '**Roblox sign-in:** if you sign in with Roblox, we receive your Roblox user ID, username, display name and avatar (the `openid` and `profile` scopes). We never ask for, see or store your Roblox password or `.ROBLOSECURITY` cookie.',
          '**Roblox data connections:** the OAuth tokens or Open Cloud API keys you approve, encrypted with a key bound to your workspace. With them we read only what you granted: your experiences, developer products and game passes, and Analytics Query API metrics such as daily users, retention, session length, crash rate, revenue and payer conversion.',
          '**Your studio’s work:** experiences, tasks, releases and updates, notes and docs, experiments, remote configs, funnels, AI conversations, agent runs, approvals and decisions.',
          '**Scripts:** the scripts the Studio plugin sends are read in memory to run checks and are not kept. We save the results: a hash, size, counts, and findings with a few lines of code around each one (patterns that look like credentials are masked first). AI fix suggestions also keep each proposed edit: the exact original lines it would replace and the new code.',
          '**Player data from your game:** only if you install the shipLua SDK. See "Players in your game" below.',
          '**Billing:** if you buy a plan or credits, Stripe handles your card. We store the Stripe customer and subscription IDs, your plan, invoice status and your credit balance. We never see your full card number.',
          '**Waitlist, access requests and messages:** the email, name and text you send on the request-access, pricing waitlist or contact forms, and problem reports you send from the app (with the page and browser they came from).',
          '**Tokens for the Studio plugin, CLI and AI tools:** stored only as hashes. They are shown to you once.',
          '**Security records:** an activity log of who did what and when, with IP address and browser, and sign-in alerts. When you accept these terms we record the version, the time and a salted hash of your IP address, not the address itself.',
          '**Server and error logs:** our host keeps request logs (such as IP address, path and timing) for a limited time. If error reporting is turned on, crash reports go to Sentry. Request bodies, cookies, tokens and other sensitive fields are removed from our logs.',
        ),
      ],
    },
    {
      heading: 'Players in your game',
      blocks: [
        p(
          'When a developer installs the shipLua SDK in their game, the game server sends us gameplay events. We process this data for that developer, to show them their own analytics. We do not use it for anything else.',
        ),
        ul(
          'Each player is stored as a pseudonymous key: a keyed hash of their Roblox user ID that is different in every experience. We never store the raw Roblox user ID, username or display name, so the same player cannot be linked across games through shipLua.',
          'Along with that key we store the event names and properties the developer chooses to send (up to 20 per event), purchases, the player’s platform (such as desktop or mobile) and two-letter country code, and the place, version and a hashed server ID.',
          'While a workspace is open, raw events are deleted after 90 days. Daily totals are kept while the experience exists in shipLua.',
          'Players can send feedback through a form the developer adds. The note is stored with a short pseudonymous code, names of players in the server are replaced before it is sent, and it is deleted after 30 days by default (the developer can choose 7 to 365 days).',
        ),
        p(
          'Developers must not send names, chat messages, contact details or other personal information in event properties. Players and parents who want their data removed can ask the game’s developer, or contact us with the game and we will pass the request on and help.',
        ),
      ],
    },
    {
      heading: 'How we use it',
      blocks: [
        ul(
          'To run shipLua for your studio: sign-in, dashboards, checks, alerts, AI answers and plans, billing and support.',
          'To keep it safe: rate limits, abuse and fraud checks, the activity log and sign-in alerts.',
          'To email you about your account: verification, sign-in and security alerts, invitations, beta access, billing receipts and replies to your reports. We do not send marketing email.',
          'To fix problems, using error reports and the reports you send us.',
        ),
        p(
          'We do not sell your data, share it for advertising, or show it to other studios. The Market and similar-games views use only public information about public Roblox experiences, not other customers’ private data.',
        ),
      ],
    },
    {
      heading: 'AI features',
      blocks: [
        p(
          'shipLua’s AI features (the assistant and chat, agent runs, AI script review, Studio fix suggestions, update planning, alerts and feedback themes) use Anthropic’s Claude models through Anthropic’s API. When you use one, we send Anthropic your request and the studio data needed to answer it, such as metrics, tasks, notes, feedback or selected scripts.',
        ),
        ul(
          'shipLua never adds your password, your Roblox connection tokens, the API keys you give us or your payment details to prompts. What you send yourself, such as a question you type or a script you choose, goes as written. Scripts are checked for common credential formats first, but that cannot catch every secret, so keep keys and other private values out of code you send.',
          'Under Anthropic’s commercial terms, data sent through its API is not used to train its models by default. Anthropic keeps it for a limited time under its own policies.',
          'Scripts sent for AI review or fix suggestions are encrypted until the job runs and erased when it ends. An AI review that never runs is erased after 24 hours.',
          'We do not use your studio’s data to train AI models.',
        ),
        p(
          '**Your own key in Studio:** if you put your own Anthropic key into the Studio plugin, it is saved in that Studio’s plugin settings on your computer and sent only to `api.anthropic.com`. shipLua never receives the key or those conversations; Anthropic’s terms with you apply. The same goes for AI tools you run yourself through the shipLua CLI.',
        ),
        p(
          '**AI improvement (optional, off by default):** in Settings you can choose to let shipLua use your AI investigations (question, tools used, answer, your feedback and what you decided) to improve its prompts and examples. Capture is not running yet; if you turn it on now, it applies once it ships. You can turn it off at any time, which stops new capture.',
        ),
      ],
    },
    {
      heading: 'Who processes data for us',
      blocks: [
        ul(
          '**Render** (United States): hosts the website, API, database and job queue.',
          '**Roblox:** the official APIs you connect, and Roblox sign-in.',
          '**Anthropic:** AI features, as described above.',
          '**Namecheap (Private Email):** hosts our mailboxes and sends our emails, so it receives your email address and the content of emails we send you or you send us.',
          '**Stripe:** payments, if you buy a plan or credits.',
          '**Sentry:** error reports, only when error reporting is turned on.',
          '**Cloudflare (Turnstile):** when many sign-ins fail, a sign-in from a browser you have not used before may be asked to confirm you are a person. Only then, the login page loads Cloudflare’s check, which receives your IP address and browser signals to tell people from bots, and we send Cloudflare the result token and your IP address to verify it.',
        ),
        p(
          'We may also share information if the law requires it, to protect people or the service from harm, or with a buyer if shipLua is ever sold, who would have to follow this policy.',
        ),
      ],
    },
    {
      heading: 'Cookies and browser storage',
      blocks: [
        p(
          'One cookie keeps you signed in (`__Host-lf_session`, HttpOnly and Secure), and one remembers for 90 days that this browser signed in before (`__Host-lf_device`), so it can skip the sign-in human check. Short-lived cookies (15 minutes or less) carry a Roblox sign-in in progress. A theme cookie, kept for a year, remembers light or dark mode so pages open in the right one. Your browser’s local storage remembers small preferences such as theme and dismissed tips, and a random browser id that the app sends with requests so a ban on this browser can be enforced (we keep only a hash of it with your sessions). There are no advertising or tracking cookies and no third-party analytics scripts; the only third-party script is Cloudflare’s sign-in check, loaded only when needed. Game thumbnails load from Roblox’s image servers (rbxcdn.com), which see your IP address like any image request. The [cookie policy](/cookies) lists each cookie.',
        ),
      ],
    },
    {
      heading: 'How long we keep it',
      blocks: [
        ul(
          '**Account and workspace data:** while the account or workspace exists.',
          '**Roblox connections:** until you disconnect. We then ask Roblox to revoke the grant and destroy the stored tokens. You can also remove shipLua under Authorized apps in your Roblox security settings.',
          '**Scripts sent from the Studio plugin:** not kept; only the findings and short masked excerpts are saved.',
          '**Raw game events:** 90 days. **Player feedback:** 30 days by default (7 to 365).',
          '**Expired sign-in sessions and email links:** removed about a week after they expire.',
          '**Activity log and terms acceptance records:** kept as security and legal records. The activity log is append-only: the database refuses edits and deletions.',
          '**Database backups** made by our host can hold copies for a short time after deletion.',
        ),
      ],
    },
    {
      heading: 'Deleting your account and your rights',
      blocks: [
        p(
          'You can change your email or password in **Settings › Account**. A new email only takes effect after you open the link we send to it, and we tell your old address. You can delete your account there too. That removes your passwords, passkeys, two-step setup, sessions, Roblox sign-in link and memberships, revokes your tokens and the Roblox grants you created, and replaces your email and name with placeholders. Workspaces where you were the only member are closed at once and no one can open them. Permanently erasing a closed workspace’s content is not automatic yet: email [support@shiplua.com](mailto:support@shiplua.com) and we will do it. Activity log and acceptance records stay, as described above.',
        ),
        p(
          'Wherever you live, you can ask us for a copy of your data (in a common machine-readable format if you want to move it), to correct it, to delete it, to stop a use you object to, or to withdraw a consent you gave (such as AI improvement, which you can also turn off in Settings), by emailing [support@shiplua.com](mailto:support@shiplua.com) or through the [contact page](/contact). We answer within 30 days. If you are in the EU or UK, we rely on our contract with you to run the service, on our legitimate interest to keep it secure, and on your consent for the optional AI improvement setting, and you can complain to your local data protection authority.',
        ),
      ],
    },
    {
      heading: 'Children',
      blocks: [
        p(
          'shipLua is a tool for game developers. You must be at least 13 to create an account, and if you are under 18 you need a parent or guardian’s permission. Paid plans must be bought by an adult. If we learn that an account belongs to a child under 13, we will delete it. Parents can contact us to review or delete their child’s account.',
        ),
        p(
          'Many Roblox players are children. shipLua does not ask for or store players’ names or Roblox IDs, and developers must not send us personal information about players. The pseudonymous player key and gameplay events are used only to give the developer analytics about their own game, never for advertising, profiling or contacting players. The developer runs the game and is responsible for any notice or parental consent the law requires for it.',
        ),
      ],
    },
    {
      heading: 'Security and where data is stored',
      blocks: [
        p(
          'Data is stored in the United States. Connections use HTTPS, provider secrets are encrypted, sign-in tokens are stored only as hashes, and every workspace is separated from the others in the code and the database. No system is perfectly secure; if a breach affects your data, we will tell you as the law requires.',
        ),
        p(
          'If you are in the EU, UK or Switzerland, your data is transferred to the United States to run shipLua. These transfers are covered by our providers’ data processing terms, which include the European Commission’s Standard Contractual Clauses (with the UK addendum) or their certification under the EU-US Data Privacy Framework.',
        ),
      ],
    },
    {
      heading: 'Changes to this policy',
      blocks: [
        p(
          'We post every new version on this page with a new date. If a change affects how we use your data, we tell you in the app or by email before it takes effect.',
        ),
      ],
    },
  ],
};

// ─────────────────────────────── Cookie policy ───────────────────────────────

export const COOKIE_POLICY: LegalDocument = {
  title: 'Cookie policy',
  updated: UPDATED,
  summary: 'Every cookie and browser storage item shipLua uses, and why there is no cookie banner.',
  sections: [
    {
      heading: 'Cookies',
      blocks: [
        ul(
          '**`__Host-lf_session`** (strictly necessary): keeps you signed in. HttpOnly, Secure, first-party. Lasts until you sign out or the session expires.',
          '**`__Host-lf_device`** (strictly necessary, security): set after you sign in, so this browser can skip the “confirm you are a person” check next time. A random value; we store only its hash with your account. HttpOnly, Secure, first-party. Lasts 90 days, and stops working when you change or reset your password.',
          '**`__Host-lf_oauth`** and **`__Host-lf_signup`** (strictly necessary): carry a Roblox sign-in or sign-up that is in progress, so the reply from Roblox can be checked. HttpOnly, Secure, first-party. Deleted after 15 minutes or less.',
          '**`lf-theme`** (preference): remembers your theme setting (dark unless you change it) so the dashboard opens in it without a flash. First-party, kept for a year, set only when you use the dashboard.',
        ),
      ],
    },
    {
      heading: 'Browser storage',
      blocks: [
        p(
          'Your browser’s local storage keeps small settings on your device, such as your theme, the last studio you opened and choices you made on screens like AI review. These settings never leave your browser and you can clear them in your browser settings.',
        ),
        p(
          'One item is sent to us: a random browser id (`shiplua.device`) that is not tied to your hardware. The app sends it with each request so we can block a banned person from signing in again from the same browser, and we keep a hashed copy with your sign-in sessions. Clearing site data, a private window or another browser makes a new one.',
        ),
      ],
    },
    {
      heading: 'What we do not use',
      blocks: [
        p(
          'No advertising cookies, no tracking pixels, no third-party analytics and no cross-site tracking. Fonts are served by shipLua itself. Game thumbnails load from Roblox’s image servers (rbxcdn.com), which see your IP address like any image request but do not get a shipLua cookie. The one third-party script is Cloudflare Turnstile, loaded on the login page only when a sign-in has to confirm it is a person, to stop automated password guessing; it is used for security, not tracking.',
        ),
      ],
    },
    {
      heading: 'Why there is no cookie banner',
      blocks: [
        p(
          'Every cookie above is either needed to sign you in or keeps a setting you chose, so privacy laws such as the EU and UK rules do not require asking first. If we ever add a cookie that is not needed, we will ask before setting it and update this page.',
        ),
      ],
    },
    {
      heading: 'Contact',
      blocks: [
        p(
          'Questions: email [support@shiplua.com](mailto:support@shiplua.com). See also the [privacy policy](/privacy).',
        ),
      ],
    },
  ],
};

// ─────────────────────────────── Refund policy ───────────────────────────────

export const REFUND_POLICY: LegalDocument = {
  title: 'Refund and cancellation policy',
  updated: UPDATED,
  summary: 'How paid plans, trials and credits are charged, cancelled and refunded.',
  sections: [
    {
      heading: 'What you pay',
      blocks: [
        ul(
          'The Individual plan is free. Paid plans are billed monthly in US dollars through Stripe. The price you see before checkout is the price you pay, plus any sales tax the law requires; there are no setup or hidden fees.',
          'Paid plans renew every month until you cancel. Credit packs are one-time purchases and never renew.',
          'Paid plans may not be on sale to everyone yet during the beta.',
        ),
      ],
    },
    {
      heading: 'Free trial',
      blocks: [
        p(
          'Each studio can try one paid plan free for 7 days, once. A card is needed to start it. If you cancel before the trial ends, nothing is charged. If you do not, the plan’s monthly price is charged when the trial ends and every month after until you cancel. **Plan and billing** shows the day the trial ends and what will be charged.',
        ),
      ],
    },
    {
      heading: 'Cancelling',
      blocks: [
        p(
          'Owners can cancel at any time in **Plan and billing › Manage payment**, without contacting us. The plan stays active until the end of the month you paid for, then the studio moves to the free plan. Your data stays; nothing is deleted because you cancel.',
        ),
      ],
    },
    {
      heading: 'Refunds',
      blocks: [
        ul(
          'Refunds are not automatic. Email [billing@shiplua.com](mailto:billing@shiplua.com) or [support@shiplua.com](mailto:support@shiplua.com) and we review each request, taking into account how much of the plan and its credits you have already used.',
          'A refund removes the credits left from that purchase.',
          'Consumers in the EU and UK can withdraw from a purchase within 14 days. Every plan and credits checkout asks you to tick that your purchase starts straight away, so a refund in those 14 days covers the part you have not used: credits left from the purchase, or the days left in the plan period. After the purchase we email you a copy of that request. A gift purchase keeps the full 14-day refund while the gift is unredeemed. Nothing in this policy limits other rights the law gives you.',
          'Included credits reset each month and do not roll over. Purchased packs last 365 days, and promotional credits 90 days. Credits have no cash value.',
        ),
      ],
    },
    {
      heading: 'Failed payments',
      blocks: [
        p(
          'If a renewal fails, you keep the plan for 7 days while you update your card, then the studio moves to the free plan. Nothing is deleted because of a payment problem.',
        ),
      ],
    },
    {
      heading: 'Contact',
      blocks: [
        p(
          'Billing questions: email [billing@shiplua.com](mailto:billing@shiplua.com). The full rules are in the [terms of service](/terms).',
        ),
      ],
    },
  ],
};

// ─────────────────────────────── Terms of service ───────────────────────────────

export const TERMS_OF_SERVICE: LegalDocument = {
  title: 'Terms of service',
  updated: UPDATED,
  summary: 'The rules for using shipLua during its invite-only beta.',
  sections: [
    {
      heading: 'Agreement',
      blocks: [
        p(
          'These terms are an agreement between you and the people who run shipLua (see the [privacy policy](/privacy) for who we are). By creating an account or accepting them in the app, you agree to them, to the [Data Use Policy](/data-use), and to the [privacy policy](/privacy). If you use shipLua for a studio or company, you confirm you may agree on its behalf.',
        ),
      ],
    },
    {
      heading: 'Who can use shipLua',
      blocks: [
        p(
          'You must be at least 13. If you are under 18, a parent or guardian must agree to these terms with you. Only adults can buy paid plans or credits.',
        ),
      ],
    },
    {
      heading: 'Beta',
      blocks: [
        p(
          'shipLua is in an invite-only beta. Features change, some are still being built, and the service may be slow, unavailable or reset. Do not rely on it as the only copy of anything important.',
        ),
      ],
    },
    {
      heading: 'Your account',
      blocks: [
        ul(
          'Keep your sign-in details and tokens secret. Tokens for the Studio plugin, the CLI and AI tools act as you; revoke any you no longer use.',
          'One person per account. A shipLua account can have one Roblox account for sign-in.',
          'You are responsible for what happens in your account. Tell us at once if you think someone else has access.',
          'Workspace owners decide who joins and what each role can do.',
        ),
      ],
    },
    {
      heading: 'Roblox',
      blocks: [
        p(
          'shipLua is not affiliated with or endorsed by Roblox Corporation. It uses Roblox’s official OAuth and Open Cloud APIs, some of which are in beta; Roblox can change or remove them, and features that depend on them may stop working. You must follow Roblox’s Terms of Use and creator rules for your games. shipLua never asks for your Roblox password or cookie.',
        ),
      ],
    },
    {
      heading: 'Your content',
      blocks: [
        p(
          'You keep ownership of your games, scripts, data and everything you put into shipLua. You give us permission to store, process and show it to your workspace, and to send it to the providers listed in the [privacy policy](/privacy) when a feature you use needs it, only to run shipLua for you. If you send us ideas or feedback, we may use them without owing you anything.',
        ),
        p('Only connect experiences and upload code you have the right to use.'),
      ],
    },
    {
      heading: 'Player data and the SDK',
      blocks: [
        p(
          'If you install the shipLua SDK or feedback form in a game, you decide what is collected and you are responsible for following Roblox’s rules and the law towards your players, many of whom are children, including any notice or parental consent the law requires. Do not send names, chat, contact details or other personal information in events or properties. We process player data only on your behalf and on your instructions, under the processing terms in the [Data Use Policy](/data-use), which form part of these terms.',
        ),
      ],
    },
    {
      heading: 'AI features',
      blocks: [
        ul(
          'AI answers, plans and code suggestions can be wrong. Check them before you rely on them; you are responsible for what you ship.',
          'AI in shipLua proposes changes; a person approves them. If you choose an approval mode that applies changes automatically, you accept those changes as your own. Anything that touches purchases always waits for a person.',
          'If you use your own Anthropic key or your own AI tool, your agreement with that provider also applies, and you pay them directly.',
          'Do not use AI features to make harmful content or anything Anthropic’s usage policies forbid.',
        ),
      ],
    },
    {
      heading: 'Plans, credits and payment',
      blocks: [
        p(
          'The Individual plan is free. Paid plans may not be open to everyone yet; when you buy one, these rules apply:',
        ),
        ul(
          'Paid plans are billed monthly in US dollars through Stripe and renew until you cancel. Cancel from **Plan and billing**; the plan stays until the end of the period you paid for.',
          'Each studio can try one paid plan free for 7 days, once. A card is needed to start it. Cancel before day 7 and nothing is charged.',
          'Included credits reset each month. Purchased credit packs last 365 days. Promotional credits (beta codes, referrals, gifts) expire after 90 days. Credits have no cash value and cannot be transferred or sold.',
          'Payments are not refundable except where the law requires it or we decide to refund. A refund removes the credits left from that purchase.',
          'If you are a consumer in the EU or UK, you can withdraw from a purchase within 14 days. At a plan or credits checkout you ask us to start straight away and acknowledge that, if you then withdraw within those 14 days, the refund covers only the part you have not used. We record that request with the checkout. A gift purchase keeps the full 14-day refund while the gift is unredeemed.',
          'If a renewal fails, you keep the plan for 7 days, then the studio moves to the free plan. Nothing is deleted because of a payment problem.',
          'We will tell you at least 30 days before a price change affects you. Prices do not include taxes that may apply.',
        ),
      ],
    },
    {
      heading: 'Acceptable use',
      blocks: [
        ul(
          'Do not attack, overload, probe or try to get around the security, limits or credit system of the service.',
          'Do not access or try to access another studio’s workspace, or scrape the service.',
          'Do not upload malware or content you have no right to share.',
          'Do not resell shipLua or share an account to get around plan limits.',
          'Do not use shipLua to break Roblox’s rules or the law, or to build mechanics that trick players, especially children, into spending.',
        ),
      ],
    },
    {
      heading: 'Copyright complaints',
      blocks: [
        p(
          'If you believe something stored in shipLua infringes your copyright, email [support@shiplua.com](mailto:support@shiplua.com) with: your contact details, the work you own, where the material is in shipLua, a statement that you believe in good faith the use is not authorised, a statement that your notice is accurate and that you are the owner or authorised to act for them, and your signature. We review each notice, remove or disable material that infringes, and tell the person who added it, who can reply if they think we made a mistake. We may close the accounts of people who repeatedly infringe.',
        ),
      ],
    },
    {
      heading: 'Suspension and ending',
      blocks: [
        p(
          'You can stop using shipLua and delete your account at any time in Settings. We may suspend or close accounts that break these terms or put the service or other people at risk, and we will tell you why unless the law or safety stops us. If we shut shipLua down, we will give at least 30 days’ notice so you can ask us for a copy of your data.',
        ),
      ],
    },
    {
      heading: 'No warranty',
      blocks: [
        p(
          'shipLua is provided "as is" and "as available". Analytics can be delayed, estimated or incomplete (Roblox marks some numbers as projected or not statistically significant), and checks cannot find every problem. To the extent the law allows, we make no promises that the service is accurate, uninterrupted or fit for a particular purpose.',
        ),
      ],
    },
    {
      heading: 'Limits on liability',
      blocks: [
        p(
          'To the extent the law allows, we are not liable for indirect or consequential losses, such as lost revenue, players or data, and our total liability for any claim is limited to the greater of what you paid us in the 12 months before the claim or US$50. Some places do not allow these limits, so they may not apply to you.',
        ),
        p(
          'You agree to cover claims brought against us by others because of your content, your games or your breach of these terms, to the extent the law allows.',
        ),
      ],
    },
    {
      heading: 'Law',
      blocks: [
        p(
          'These terms are governed by the laws of the State of Florida and the United States. Disputes go to the courts in Florida, unless the law where you live gives you the right to bring them locally.',
        ),
      ],
    },
    {
      heading: 'General',
      blocks: [
        ul(
          'These terms, the Data Use Policy and the policies they link to are the whole agreement between you and us about shipLua.',
          'If a court finds part of these terms unenforceable, the rest still applies.',
          'If we do not enforce a term straight away, we can still enforce it later.',
          'We may transfer these terms to a company we form to run shipLua, or to a buyer of shipLua, who must keep them. You may not transfer them without our agreement.',
          'Sections that by their nature should last after your account ends, such as payment, your content licence for feedback, no warranty, limits on liability and law, keep applying.',
          'We are not responsible for delays or failures caused by events outside our reasonable control, such as outages at Roblox or our providers.',
        ),
      ],
    },
    {
      heading: 'Changes to these terms',
      blocks: [
        p(
          'When these terms or the Data Use Policy change, we publish a new version with a new date, and you are asked to accept it the next time you use shipLua. Each acceptance is recorded with the version, the time and a hash of your IP address. If you do not agree, stop using shipLua and delete your account.',
        ),
      ],
    },
    {
      heading: 'Contact',
      blocks: [
        p(
          'Questions about these terms: email [support@shiplua.com](mailto:support@shiplua.com) or use the [contact page](/contact). Billing: [billing@shiplua.com](mailto:billing@shiplua.com).',
        ),
      ],
    },
  ],
};

// ─────────────────────────────── Data Use Policy ───────────────────────────────

export const DATA_USE_POLICY: LegalDocument = {
  title: 'Data Use Policy',
  updated: UPDATED,
  summary:
    'The promises shipLua makes about how it uses your studio’s data, your players’ data and AI.',
  sections: [
    {
      heading: 'What this covers',
      blocks: [
        p(
          'This policy sets out how shipLua uses the data you and your games give it. You accept it with the [terms of service](/terms). The [privacy policy](/privacy) lists everything we collect and how long we keep it.',
        ),
      ],
    },
    {
      heading: 'We use your data to run shipLua for you',
      blocks: [
        p(
          'Your studio’s data is used to give your workspace its dashboards, checks, alerts, AI answers and plans, billing and support, and to keep the service secure. Members of your workspace see it according to their roles. Workspaces are kept apart in the code and the database.',
        ),
        p(
          'Our team can look at account and workspace records only to give support you ask for, to investigate abuse or security problems, or when the law requires it. Changes made through admin tools are recorded in the activity log.',
        ),
      ],
    },
    {
      heading: 'We do not sell it or use it for ads',
      blocks: [
        p(
          'We do not sell your data, share it for advertising, or show it to other studios. Comparisons with other games use only public Roblox information and Roblox’s own benchmarks.',
        ),
      ],
    },
    {
      heading: 'Your players’ data',
      blocks: [
        ul(
          'shipLua processes player data from the SDK and feedback form only for the developer who installed it, to show that developer their analytics.',
          'Players are pseudonymous: a keyed hash of the Roblox user ID that differs per experience. Raw Roblox IDs and names are not stored.',
          'While a workspace is open, raw events are deleted after 90 days and player feedback after 30 days by default, or on the schedule the developer sets (7 to 365 days).',
          'We never use player data for advertising, to profile individual players, or for any other customer.',
        ),
      ],
    },
    {
      heading: 'Processing terms for player data',
      blocks: [
        p(
          'For player data, the developer who installs the SDK or feedback form controls the data and shipLua processes it for them. Where data protection law (such as the GDPR or UK GDPR) needs a processing agreement, these commitments are that agreement:',
        ),
        ul(
          'We process player data only to provide shipLua to the developer, following the settings they choose, unless the law requires otherwise (we will tell them if it does, unless the law forbids it).',
          'Only people who need it to run shipLua can access it, and they are bound to keep it confidential.',
          'We protect it with the measures in the [privacy policy](/privacy): encryption in transit, per-experience pseudonymous keys, workspace separation and access logging.',
          'Our sub-processors are Render (hosting, United States) and, only for features the developer uses, Anthropic (AI). We update the list on this page before adding or replacing one, and developers can object by stopping use of the SDK.',
          'We help developers answer players’ requests to see or delete their data, and with security or impact assessments where needed.',
          'We tell the developer without undue delay if we learn of a breach affecting their players’ data.',
          'When the developer asks us at [support@shiplua.com](mailto:support@shiplua.com), we delete its player data within 30 days, except copies in short-lived backups. Removing an experience or closing a workspace hides the data but does not erase it yet. While a workspace is open, raw events expire after 90 days.',
          'We give developers the information needed to show these commitments are met and answer reasonable questions about them.',
          'Transfers to the United States are covered by the safeguards described in the [privacy policy](/privacy).',
        ),
      ],
    },
    {
      heading: 'Scripts and place files',
      blocks: [
        p(
          'Uploaded place files and scripts sent from the Studio plugin are read in memory and not kept; only the findings and short masked excerpts are saved, plus, for AI fix suggestions, each proposed edit with the original lines it replaces. Scripts sent for AI review or fix suggestions are encrypted until the job runs and erased when it ends.',
        ),
      ],
    },
    {
      heading: 'AI',
      blocks: [
        ul(
          'AI features send only the request and the studio data needed to answer it to Anthropic, which processes it for us. Under Anthropic’s commercial terms, API data is not used to train its models by default.',
          'shipLua never adds your password, your Roblox connection tokens, the API keys you give us or payment details to prompts. Questions you type and scripts you send go as written, after common credential formats are masked in scripts, so keep secrets out of what you send.',
          'We do not train AI models on your data.',
          'With your own Anthropic key in Studio, the key and the conversation go straight to Anthropic and never reach shipLua.',
          'AI proposes; people approve. AI never changes your game or your Roblox settings without the approval mode you chose.',
        ),
      ],
    },
    {
      heading: 'AI improvement (optional, off by default)',
      blocks: [
        p(
          'Separately from accepting this policy, you can turn on AI improvement in Settings. If you do, shipLua may keep your AI investigations (question, tools used, answer, your feedback and what you decided) to improve its own prompts, examples and search. Player data is not included. Capture is not running yet; if you turn it on now, it applies once it ships. You can turn it off at any time: new capture stops, and captures we still hold are removed when you opt out or delete your account. Improvements already made from earlier captures cannot be undone.',
        ),
      ],
    },
    {
      heading: 'Deletion',
      blocks: [
        p(
          'You can delete your account in Settings, and developers control how long player data is kept. Activity log entries and acceptance records are kept as security and legal records. Details are in the [privacy policy](/privacy).',
        ),
      ],
    },
    {
      heading: 'Contact',
      blocks: [
        p(
          'Questions about how we use data: email [support@shiplua.com](mailto:support@shiplua.com) or use the [contact page](/contact).',
        ),
      ],
    },
  ],
};

/**
 * The exact text stored in `policy_documents.body` (its SHA-256 is the content hash). Older stored
 * versions start with "DRAFT", which is how the API reports `draft: true` for them.
 */
export function legalDocumentMarkdown(doc: LegalDocument): string {
  const lines: string[] = [];
  lines.push(`# ${doc.title}`, '', doc.updated, '', doc.summary);
  for (const section of doc.sections) {
    lines.push('', `## ${section.heading}`);
    for (const block of section.blocks) {
      lines.push('');
      if ('p' in block) {
        lines.push(block.p);
      } else {
        for (const item of block.ul) lines.push(`- ${item}`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
