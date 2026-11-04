import type { ErrorCode } from '@luaflow/contracts';
import { ApiError } from './api';

/**
 * Friendly copy for API error codes when the payload has no usable message. Prefer the API's
 * safe `message` when it is a normal sentence; never surface null, undefined, raw JSON, or stacks.
 */
const CODE_FALLBACK: Record<ErrorCode, string> = {
  validation_failed: 'Check the highlighted fields and try again.',
  unauthenticated: 'Sign in again to continue.',
  csrf_failed: 'This page went stale. Refresh and try again.',
  forbidden: 'You do not have permission to do that.',
  mfa_required: 'Turn on two-factor authentication in Settings to continue.',
  not_found: 'That item was not found.',
  conflict: 'Something changed. Refresh and try again.',
  payload_too_large: 'That file or payload is too large.',
  unsupported_format: 'That format is not supported.',
  rate_limited: 'Too many requests. Wait a moment and try again.',
  challenge_required: 'Please confirm you are a person to continue.',
  plan_limit_reached: 'This plan’s limit is reached. Upgrade or wait for the period to reset.',
  module_disabled: 'This module is turned off for this studio.',
  provider_unavailable: 'A connected service is unavailable. Try again shortly.',
  internal: 'Something went wrong on our side. Try again in a moment.',
};

/** The one catch-all line; callers pass nothing and get this. */
export const GENERIC_ERROR = 'Something went wrong. Try again.';

const BAD_LITERALS = new Set(['', 'null', 'undefined', 'NaN', '[object Object]', 'Error']);

/** True when a string is safe to show a person (not empty, not a nullish literal, not JSON-ish). */
export function isDisplayableMessage(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  if (!text || BAD_LITERALS.has(text)) return false;
  if (text.startsWith('{') || text.startsWith('[')) return false;
  if (/^\s*at\s+\S+/m.test(text) && text.includes('\n')) return false;
  return true;
}

export interface FriendlyError {
  title: string;
  description: string;
  /** Optional next step the UI can offer (label + in-app path). */
  action?: { label: string; href: string };
  /** The API's reference for support, when the error came from the API. */
  requestId?: string;
}

/**
 * Map any thrown value to copy a toast or form can show. Never returns "null" / "undefined".
 * Recognises common requirement failures (SDK not connected, Roblox not linked) and suggests a
 * setup path.
 */
export function friendlyError(error: unknown, fallback = GENERIC_ERROR): FriendlyError {
  if (error instanceof ApiError) {
    const code = error.body.code;
    const raw = error.body.message;
    const description = isDisplayableMessage(raw) ? raw.trim() : CODE_FALLBACK[code];
    const action = actionFor(error, description);
    return {
      title: titleFor(code),
      description,
      ...(action ? { action } : {}),
      ...(isDisplayableMessage(error.body.requestId)
        ? { requestId: error.body.requestId.trim() }
        : {}),
    };
  }
  if (error instanceof Error && isDisplayableMessage(error.message)) {
    const action = actionForMessage(error.message);
    return {
      title: 'That didn’t work',
      description: error.message.trim(),
      ...(action ? { action } : {}),
    };
  }
  if (isDisplayableMessage(error)) {
    const action = actionForMessage(error);
    return {
      title: 'That didn’t work',
      description: error.trim(),
      ...(action ? { action } : {}),
    };
  }
  return { title: 'That didn’t work', description: fallback };
}

/** One-line description for forms and toast descriptions. */
export function errorMessage(error: unknown, fallback = GENERIC_ERROR): string {
  return friendlyError(error, fallback).description;
}

function titleFor(code: ErrorCode): string {
  switch (code) {
    case 'unauthenticated':
      return 'Sign in required';
    case 'forbidden':
    case 'csrf_failed':
      return 'Not allowed';
    case 'mfa_required':
      return 'Two-factor authentication needed';
    case 'not_found':
      return 'Not found';
    case 'rate_limited':
      return 'Slow down';
    case 'plan_limit_reached':
      return 'Plan limit reached';
    case 'module_disabled':
      return 'Module turned off';
    case 'provider_unavailable':
      return 'Service unavailable';
    case 'validation_failed':
      return 'Check your input';
    case 'conflict':
      return 'Already changed';
    default:
      return 'That didn’t work';
  }
}

function actionFor(error: ApiError, message: string): { label: string; href: string } | undefined {
  return actionForMessage(message) ?? actionForCode(error.body.code);
}

function actionForCode(code: ErrorCode): { label: string; href: string } | undefined {
  if (code === 'plan_limit_reached') {
    return { label: 'View plan', href: '/billing' };
  }
  if (code === 'unauthenticated') {
    return { label: 'Sign in', href: '/login' };
  }
  if (code === 'mfa_required') {
    return { label: 'Turn on two-step sign-in', href: '/settings?tab=security' };
  }
  return undefined;
}

function actionForMessage(message: string): { label: string; href: string } | undefined {
  const lower = message.toLowerCase();
  if (
    lower.includes('sdk') &&
    (lower.includes('not connected') ||
      lower.includes('install') ||
      lower.includes('no key') ||
      lower.includes('first event') ||
      lower.includes('waiting'))
  ) {
    return { label: 'Set up the SDK', href: '/docs/install-sdk' };
  }
  if (
    lower.includes('roblox') &&
    (lower.includes('not connected') ||
      lower.includes('connect') ||
      lower.includes('reconnect') ||
      lower.includes('oauth') ||
      lower.includes('permission'))
  ) {
    return { label: 'Connect Roblox', href: '/docs/connect-roblox' };
  }
  if (lower.includes('ingest') && (lower.includes('key') || lower.includes('event'))) {
    return { label: 'Open integration', href: '/docs/install-sdk' };
  }
  return undefined;
}
