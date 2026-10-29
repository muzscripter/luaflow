import { describe, expect, it } from 'vitest';
import { splitSignupCode } from './signup-code';

describe('the one sign-up code field', () => {
  it('sends invite and referral codes to sign-up', () => {
    expect(splitSignupCode(' INV-ABCD ')).toEqual({ accessCode: 'INV-ABCD', betaCode: '' });
    expect(splitSignupCode('REF-123456')).toEqual({ accessCode: 'REF-123456', betaCode: '' });
  });

  it('keeps beta codes for Billing instead', () => {
    expect(splitSignupCode('sl-abcd-efgh-jkmn')).toEqual({
      accessCode: '',
      betaCode: 'SL-ABCD-EFGH-JKMN',
    });
  });

  it('sends nothing for an empty field', () => {
    expect(splitSignupCode('  ')).toEqual({ accessCode: '', betaCode: '' });
  });
});
