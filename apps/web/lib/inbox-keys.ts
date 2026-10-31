/** Elements that own the keyboard: typing fields and any open dialog (including the confirm one). */
export const KEY_OWNERS =
  'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]';

interface Closest {
  closest(selector: string): unknown;
}

/**
 * Inbox shortcuts (j/k, arrows, e, u, Esc) must not fire while typing or while a dialog is open,
 * so the item a person confirms is the one still on screen. `dialogOpen` covers focus that left
 * the dialog (the key event then targets the page, not the dialog).
 */
export function inboxKeysBlocked(target: Closest | null, dialogOpen: boolean): boolean {
  return dialogOpen || Boolean(target?.closest(KEY_OWNERS));
}
