/**
 * @typedef {object} ProviderMessage
 * @property {'system' | 'user' | 'assistant'} role
 * @property {string} content
 */

/**
 * @typedef {object} ProviderCompletion
 * @property {string} text
 * @property {string} [raw]
 */

/**
 * @typedef {object} Provider
 * @property {string} id
 * @property {string} model
 * @property {(messages: ProviderMessage[], opts?: { temperature?: number }) => Promise<ProviderCompletion>} complete
 */

export {};
