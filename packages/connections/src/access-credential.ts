import { inspect } from 'node:util';
import type { RobloxCredential } from './roblox-port.js';

const REDACTED = '[redacted]';

/**
 * A short-lived Roblox credential for worker code. It cannot be serialized or printed, so it
 * never ends up in an API response, a log line or an error report by accident.
 */
export class AccessCredential {
  readonly #credential: RobloxCredential;

  constructor(
    credential: RobloxCredential,
    readonly connectionId: string,
  ) {
    this.#credential = credential;
  }

  /** Hands the raw credential to one call and nowhere else. */
  use<T>(fn: (credential: RobloxCredential) => Promise<T>): Promise<T> {
    return fn(this.#credential);
  }

  toJSON() {
    return REDACTED;
  }

  toString() {
    return REDACTED;
  }

  [inspect.custom]() {
    return `AccessCredential(${REDACTED})`;
  }
}
