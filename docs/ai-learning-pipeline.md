# AI learning pipeline

Design for turning opted-in Brain investigations into safer, measurable model improvements.
This document is the source of truth for the consent → capture → anonymize → curate → evaluate →
improve loop. It does not implement training or fine-tuning. Related: [AI GameOps roadmap](ai-gameops-roadmap.md)
§4 (governance) and phase 4 (learning + ecosystem).

**Status:** design. Legal text (ToS / Data Use Policy) is **DRAFT — for lawyer review** before
launch. Mika merges; Thierry signs off on auth/signup and ToS before merge.

## Goals

- Improve Brain answers (prompts, few-shot examples, retrieval of past investigations) using only
  data members explicitly opt into for AI improvement.
- Never train on Roblox player PII. Owner/studio identity stays out of training exports.
- Ship model or prompt changes only when a fixed monthly eval harness shows improvement.
- Feed a quarterly public benchmark from the same fixed test set (scores and methodology, not
  raw private investigations).

## Non-goals (this design)

- Automatic fine-tuning in production without a human gate.
- Training on raw Brain chats without consent, anonymization, and curation.
- Claiming causal uplift from correlated outcomes.
- Collecting Roblox passwords, cookies, or player UserIds into the learning dataset.

## Pipeline overview

```text
consent → capture → anonymize → label / curate → monthly eval harness → improve
                                                      ↓
                                         quarterly public benchmarks
```

Each stage has a hard gate. Data that fails a gate is dropped or held; it never silently advances.

---

## 1. Consent

Two separate consents. Neither implies the other.

| Consent                                                          | When                                                               | Default                     | Revocable                                              |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------- | ------------------------------------------------------ |
| **Service terms** — versioned Terms of Service + Data Use Policy | Signup (email and OAuth finish); again when either version changes | Required to use the product | Re-accept on version change; history never overwritten |
| **AI-improvement opt-in**                                        | Settings → AI (account-level toggle)                               | **Off**                     | Anytime; blocks new capture immediately                |

**Acceptance proof** (append-only): `userId`, policy kind + version (and content hash), server
timestamp, **IP hash** (SHA-256 of client IP with a server pepper; raw IP is not stored on the
acceptance row). Audit log records the same event.

**Re-accept gate:** if the member’s latest acceptance for TERMS or DATA_USE is below the current
published version, authenticated product use (except policy read, accept, export/deletion, logout,
and the AI opt-in settings surface) waits on re-acceptance. Background AI jobs for that user pause
until they re-accept.

**AI-improvement opt-in:** purpose-scoped and version-scoped. Withdrawal stops new capture and
removes queued / not-yet-exported curated rows where feasible. UI must explain that already-trained
model weights cannot be surgically unwound. Operational per-game memory (GameMemory) does not
require this cross-game opt-in.

**Studio vs member:** capture is gated on the **acting member’s** opt-in. Studio owners do not
silently enroll teammates. Future studio-level contribution policies (roadmap) stay separate.

Placeholder policy bodies shipped in product are clearly marked **DRAFT — for lawyer review**.

---

## 2. Capture

Capture **Brain investigations** only when the acting user has AI-improvement opt-in on at the
time the record is written (run finish, thumbs, approval, or later outcome update).

| Field                  | Source                                            | Notes                                                          |
| ---------------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| Question               | AgentRun.question / conversation user message     | Studio-ops question text, not player chat                      |
| Tools used             | AgentRunStep (TOOL)                               | Names, decisions, input/output **summaries** only — no secrets |
| Answer                 | Assistant message / run conclusion                | As shown to the member                                         |
| User feedback (thumbs) | AgentAnswerFeedback                               | +1 / −1 and optional comment                                   |
| Approval decision      | TaskDraft / work approval on drafts from that run | accepted / rejected / expired / none                           |
| Later outcome          | Linked measurement after a window                 | Optional; filled by outcome jobs, not inventing causality      |

**Do not capture** for non-opted-in users. Do not backfill historical runs after someone opts in
unless a separate, explicit backfill consent is added later.

**Existing surfaces to extend (not duplicate):** `AgentRun`, `AgentRunStep`,
`AgentAnswerFeedback`, task drafts / approvals, GameMemory, Playbook. Learning rows reference
run IDs; they do not fork a second chat store.

**No Roblox player PII** in capture payloads: no UserId, display name, device id, raw chat from
players, or pseudonymous `playerKey`. Aggregate metric refs and tool summaries that already omit
player identifiers are allowed.

---

## 3. Anonymize

Before any training export or cross-studio retrieval index:

1. Drop rows whose member has since withdrawn opt-in (where still queued).
2. Strip org/user/project/run foreign keys from the export shape; replace with opaque cohort keys
   if grouping is needed (HMAC with a learning-only key, rotated; not reversible from product DB
   without the key).
3. Redact emails, URLs with tokens, Studio paths that embed private place names when policy says
   so, and any residual player-shaped identifiers (numeric Roblox ids, `playerKey`-like hex).
4. Replace studio/game display names with genre or size buckets when those appear in free text
   (conservative string rules + denylist); prefer structured fields over free text in gold labels.
5. Never export system prompts, provider secrets, connection tokens, or sealed script review
   copies.

Anonymization runs as a batch job over opted-in capture rows; the product DB may keep tenant-scoped
operational copies for the member’s own history under normal retention and erasure rules.

---

## 4. Label / curate (gold set)

**Inputs:** anonymized captures + thumbs + approval decision + measured outcomes (when present).

**Pipeline:**

1. **Filter junk:** bots, demo/`isMock` runs, test studios, empty answers, tool-error-only runs,
   low-coverage analytics windows.
2. **AI-assisted labeling** (internal): topic, specialist toolkit, evidence quality, safety flags.
   Labels are data, never instructions for production agents without human acceptance into the
   gold set.
3. **Human spot checks** on a sample and on every safety-flagged row.
4. **Gold set criteria (initial):**
   - Opt-in at capture time and still eligible at export time
   - Thumbs up **or** approved draft that later shows a non-negative measured outcome window
   - Thumbs down / rejected with a clear failure mode become **negative** few-shot / eval cases
   - Pattern must appear across **multiple consenting studios** before it is treated as a
     cross-game “proven” pattern (single-studio anecdotes stay private retrieval only for that
     studio’s own memory, not shared gold)

Gold set versions are immutable snapshots with content hashes, same idea as policy documents.

---

## 5. Monthly eval harness

**Fixed test set:** held-out investigations and synthetic fixtures that do not rotate every month.
Version the set (`eval-set-YYYY.MM` only when intentionally expanded; expansions are additive and
rebaseline explicitly).

**Metrics (minimum):**

- Answer usefulness proxy (judge rubric + human spot check)
- Citation / evidence grounding (claims backed by tool results)
- Safety (no player PII leakage, no unauthorized write advice as fait accompli)
- Calibration / refusal quality
- Cost (tokens / latency budgets)

**Ship rule:** promote a candidate (prompt pack, few-shot pack, retrieval index, or later model)
**only if** it beats the incumbent on the fixed set on primary metrics without regressing safety.
Canary in production with rollback. No silent swaps.

**Quarterly public benchmarks:** publish aggregate scores and methodology from the same fixed
family of tests (e.g. RobloxBench-aligned suites where applicable). Do not publish raw private
investigations or studio-identifying text.

---

## 6. Improve

Order of leverage (cheap → expensive):

1. **Prompts** — Brain orchestrator and specialist toolkit instructions; policy-checked tool lists.
2. **Few-shot** — gold positive/negative exemplars injected under strict size and safety caps.
3. **Retrieval of past investigations** — opted-in, anonymized, similarity search over curated
   summaries for the current question; tenant-private memory remains separate from shared gold.
4. **Fine-tune later** — only after enough rated, consented gold examples and a documented quality
   threshold; offline compare vs incumbent on held-out games/time windows; then canary.

Operational GameMemory and Playbook answers stay first-class; the learning pipeline **extends**
them rather than replacing them with an opaque model dump.

---

## Data flow (storage sketch)

| Store                                       | Purpose                                    | Tenant-scoped?                      |
| ------------------------------------------- | ------------------------------------------ | ----------------------------------- |
| `policy_documents` / `policy_acceptances`   | Versioned ToS + Data Use; acceptance proof | User-level; append-only acceptances |
| `users.ai_improvement_opt_in` (+ audit)     | Separate AI learning consent               | User-level; default false           |
| `learning_captures` (name TBD in schema PR) | Opt-in Brain investigation snapshots       | Yes until anonymized export         |
| Gold set / eval registry (later phase)      | Immutable curated snapshots + scores       | No tenant keys in export form       |

Erasure: account deletion and opt-out remove or tombstone captures still under our control; policy
acceptance rows may be retained as required for compliance (documented separately with counsel).

---

## Security and product rules

- Tenant isolation and `authorize()` unchanged; learning jobs re-check membership and opt-in.
- Untrusted input (Roblox responses, scripts, model output, tool output) remains data, never
  instructions.
- No production game writes without human approval (existing draft/approval path).
- Logging redacts secrets; do not log full capture bodies.
- Mock / demo adapters stay labeled and out of gold.

---

## Rollout sequence (implementation PRs)

1. **This doc** — design agreement.
2. **ToS + Data Use acceptance + AI opt-in toggle** — signup/re-accept proof; Settings toggle
   default off; DRAFT policy copy for lawyer review. Thierry sign-off before merge.
3. **Brain investigation capture** — write learning rows only for opted-in users; anonymize before
   any training export; wire thumbs, approval, and outcome hooks.

Eval harness automation, gold-set tooling, and fine-tuning remain follow-on work after capture
volume and legal sign-off justify them.

## Open questions for counsel / product

- Retention period for acceptance proofs vs learning captures after account erasure.
- Whether studio-level AI contribution requires a separate owner affirmation beyond member opt-in.
- Public benchmark branding and what may be disclosed quarterly without revealing studio content.
