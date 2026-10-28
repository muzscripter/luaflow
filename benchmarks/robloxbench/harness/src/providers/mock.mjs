/**
 * Deterministic local provider for harness smoke tests.
 * - model mock-gold: returns canned correct answers for exact/json tasks; simple luau stubs
 * - model mock-empty: always returns empty string
 *
 * @param {{ model?: string }} opts
 */
export function createMockProvider({ model = 'mock-gold' } = {}) {
  return {
    id: 'mock',
    model,
    async complete(messages) {
      if (model === 'mock-empty') {
        return { text: '' };
      }
      const user = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
      return { text: goldForPrompt(user) };
    },
  };
}

/** Minimal fixtures so `provider=mock` can score a few non-luau tasks locally. */
function goldForPrompt(prompt) {
  const p = prompt.toLowerCase();
  if (p.includes('x-api-key') || p.includes('which http header carries the key'))
    return 'x-api-key';
  if (p.includes('integer number of minutes')) return '15';
  if (p.includes('refresh tokens single-use')) return 'YES';
  if (p.includes('synchronous') && p.includes('asynchronous')) return 'asynchronous';
  if (p.includes('keyed hash algorithm')) return 'hmac-sha256';
  if (p.includes('download an entire place')) return 'NO';
  if (p.includes('pkce with s256')) return 'YES';
  if (p.includes('desiredcash')) return 'UNSAFE';
  if (p.includes('display name')) return 'YES';
  if (p.includes('all_of_the_above')) return 'all_of_the_above';
  if (p.includes('checkplayerarg')) {
    return JSON.stringify({
      checkPlayerArg: true,
      verifyReceiptOrPurchaseId: true,
      grantFromClientAmount: false,
      idempotentGrant: true,
    });
  }
  if (p.includes('admin password constant')) return 'YES';
  if (p.includes('highest crash rate')) return 'v13';
  if (p.includes('projected points as equal')) return 'NO';
  if (p.includes('worstbucket')) {
    return JSON.stringify({ trend: 'increasing', worstBucket: '30m+' });
  }
  if (p.includes('positive association between memory')) return 'YES';
  if (p.includes('what is the max peak')) return '2000';
  if (p.includes('notstatisticallysignificant')) return 'NO';
  if (p.includes('drop item')) {
    return 'The server must validate the player owns the item in inventory, ignore client prices/amounts, and derive rewards from server state.';
  }
  // Luau / bugfix: leave empty so graders fail unless runtime gold is supplied elsewhere
  if (p.includes('function clamp') || p.includes('exporting clamp') || p.includes('clamp(n')) {
    return `local M = {}
function M.clamp(n, minValue, maxValue)
  if n < minValue then return minValue end
  if n > maxValue then return maxValue end
  return n
end
return M
`;
  }
  return '';
}
