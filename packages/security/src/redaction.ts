export const REDACTED = '[redacted]';

/** Header names whose values must never be logged. Lowercase. */
export const REDACT_HEADER_NAMES = [
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-csrf-token',
  'proxy-authorization',
  'roblox-signature',
  'stripe-signature',
] as const;

/** Object keys whose values are always redacted, at any depth. */
export const SENSITIVE_KEY_PATTERN =
  /^(password|passwd|pass|secret|token|apikey|api_key|accesstoken|access_token|refreshtoken|refresh_token|idtoken|id_token|clientsecret|client_secret|code_verifier|codeverifier|csrftoken|csrf_token|authorization|cookie|set-cookie|x-api-key|x-csrf-token|privatekey|private_key|ciphertext|encrypteddatakey|challengetoken|recoverycodes|recoverycode|devicecode)$/i;

// JWTs, long base64/base64url runs (tokens, keys) and Roblox cookie values.
const VALUE_PATTERNS: readonly RegExp[] = [
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /_\|WARNING:-DO-NOT-SHARE-THIS[^\s"']*/g,
  // Long unbroken base64/base64url/hex runs (no '/' so URL paths of ids survive).
  /\b[A-Za-z0-9+_-]{40,}={0,2}/g,
];

/** Replaces token-shaped substrings in free text. */
export function scrubString(value: string): string {
  let result = value;
  for (const pattern of VALUE_PATTERNS) {
    result = result.replace(pattern, REDACTED);
  }
  return result;
}

/** Deep copy with sensitive keys and token-shaped strings redacted. Handles cycles. */
export function redactDeep(input: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof input === 'string') {
    return scrubString(input);
  }
  if (input === null || typeof input !== 'object') {
    return input;
  }
  if (Buffer.isBuffer(input)) {
    return REDACTED;
  }
  if (seen.has(input)) {
    return '[circular]';
  }
  seen.add(input);
  if (Array.isArray(input)) {
    return input.map((item) => redactDeep(item, seen));
  }
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    output[key] = SENSITIVE_KEY_PATTERN.test(key) ? REDACTED : redactDeep(value, seen);
  }
  return output;
}
