import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { errorMessage, friendlyError, isDisplayableMessage } from './api-errors';

describe('isDisplayableMessage', () => {
  it('rejects nullish literals and empty strings', () => {
    expect(isDisplayableMessage(undefined)).toBe(false);
    expect(isDisplayableMessage(null)).toBe(false);
    expect(isDisplayableMessage('')).toBe(false);
    expect(isDisplayableMessage('null')).toBe(false);
    expect(isDisplayableMessage('undefined')).toBe(false);
    expect(isDisplayableMessage('[object Object]')).toBe(false);
  });

  it('accepts normal sentences', () => {
    expect(isDisplayableMessage('Funnel saved')).toBe(true);
    expect(isDisplayableMessage('The SDK is not connected yet.')).toBe(true);
  });
});

describe('friendlyError', () => {
  it('uses the API safe message when present', () => {
    const error = new ApiError(400, {
      code: 'validation_failed',
      message: 'Name is required.',
    });
    expect(friendlyError(error)).toEqual({
      title: 'Check your input',
      description: 'Name is required.',
    });
  });

  it('carries the request id', () => {
    const error = new ApiError(500, { code: 'internal', message: 'Nope.', requestId: 'req_123' });
    expect(friendlyError(error).requestId).toBe('req_123');
    expect(friendlyError(new Error('x')).requestId).toBeUndefined();
  });

  it('falls back by code when the message is unusable', () => {
    const error = new ApiError(500, { code: 'internal', message: 'undefined' });
    expect(friendlyError(error).description).toMatch(/our side/i);
    expect(friendlyError(error).description).not.toContain('undefined');
  });

  it('suggests SDK setup when the message says so', () => {
    const error = new ApiError(400, {
      code: 'validation_failed',
      message: 'The SDK is not connected for this game.',
    });
    expect(friendlyError(error).action).toEqual({
      label: 'Set up the SDK',
      href: '/docs/install-sdk',
    });
  });

  it('errorMessage never returns nullish text', () => {
    expect(errorMessage(null)).not.toMatch(/null|undefined/i);
    expect(errorMessage({ body: { message: null } })).not.toMatch(/null|undefined/i);
  });

  it('names the two-step gate instead of a role problem', () => {
    const error = new ApiError(403, { code: 'mfa_required', message: 'undefined' });
    expect(friendlyError(error)).toEqual({
      title: 'Two-factor authentication needed',
      description: 'Turn on two-factor authentication in Settings to continue.',
      action: { label: 'Turn on two-step sign-in', href: '/settings?tab=security' },
    });
  });
});
