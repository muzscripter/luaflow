# Invite-only signup

Registration defaults to invite-only. The rollout migration enables `invite_only` even if the flag previously allowed open registration. Existing accounts can still sign in.

An existing platform admin with verified email and a two-step verified session can create codes from **Admin → Access → New invite**, or `POST /v1/admin/access/invites` with the usual Origin and CSRF headers:

```json
{ "label": "Beta tester", "email": null, "maxUses": 1, "expiresInDays": 7 }
```

Copy the returned code or signup link immediately; only its hash is stored. Each invite creates one account. An optional email restricts the recipient. Admins can revoke unused invites from the same panel. Existing multi-use invites with any prior use are treated as consumed; unused legacy invites allow one account.

Password signup and social signup both validate and consume the invite in the account transaction. Missing, invalid, expired, revoked, wrong-email and used codes fail without creating an account or session. Concurrent redemptions allow only one account, and a failed transaction does not consume the code. Referral codes and pending studio invitations do not bypass this requirement.

The existing **Open sign-up** admin action explicitly disables invite-only registration. Referral attribution remains available in open mode. Deleting the feature flag restores the secure invite-only default.

For a fresh installation, provision the first administrator through the deployment's trusted database setup before distributing invites. Do not temporarily expose public signup to bootstrap an administrator.
