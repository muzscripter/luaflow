import { describe, expect, it } from 'vitest';
import { KEY_OWNERS, inboxKeysBlocked } from './inbox-keys.js';

const inside = (role: string) => ({
  closest: (selector: string) => (selector.includes(`[role="${role}"]`) ? {} : null),
});

describe('inbox shortcuts', () => {
  it('stay on for the page itself', () => {
    expect(inboxKeysBlocked({ closest: () => null }, false)).toBe(false);
    expect(inboxKeysBlocked(null, false)).toBe(false);
  });

  it('stop in fields, dialogs and alert dialogs', () => {
    expect(inboxKeysBlocked(inside('dialog'), false)).toBe(true);
    expect(inboxKeysBlocked(inside('alertdialog'), false)).toBe(true);
    expect(KEY_OWNERS).toContain('input');
  });

  it('stop while a dialog is open even when focus is outside it', () => {
    expect(inboxKeysBlocked({ closest: () => null }, true)).toBe(true);
    expect(inboxKeysBlocked(null, true)).toBe(true);
  });
});
