# ADR-0005: Envelope encryption with KMS for third-party secrets

Status: Accepted (2026-10-26)

## Decision

Each secret is encrypted with its own AES-256-GCM data key; the data key is encrypted by a KMS key. AAD binds ciphertext to `lf:v1:{orgId}:{secretId}:{kind}`. Production uses AWS KMS; local development uses a clearly labeled local key adapter that refuses to run in production.

## Consequences

Database compromise alone does not reveal secrets. Revocation can crypto-shred. Each decryption is a KMS call (cache data keys briefly in worker memory only if cost requires).
