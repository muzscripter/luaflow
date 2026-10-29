/** Accounts newer than this see the tour once on their own; everyone can replay it from Help. */
const NEW_ACCOUNT_DAYS = 14;

/** True for a new account that has not seen this version of the tour in this browser. */
export function shouldAutoOpen(createdAt: string, seen: string | null, now = Date.now()): boolean {
  const age = now - new Date(createdAt).getTime();
  return seen === null && age >= 0 && age < NEW_ACCOUNT_DAYS * 24 * 60 * 60 * 1000;
}
