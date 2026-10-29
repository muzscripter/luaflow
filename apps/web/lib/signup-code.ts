/**
 * One sign-up code field takes both kinds: beta codes (SL-…) are promotional credits, carried to
 * Billing; anything else is the invite or referral code sign-up checks.
 */
export function splitSignupCode(text: string): { accessCode: string; betaCode: string } {
  const code = text.trim();
  return /^SL-/i.test(code)
    ? { accessCode: '', betaCode: code.toUpperCase() }
    : { accessCode: code, betaCode: '' };
}
