import { makeFinding, type AnalyzedScript, type Rule } from '../findings.js';
import { findCalls } from '../luau/analysis.js';
import {
  findReceiptAssignments,
  handlerContains,
  handlerMentions,
  type ReceiptAssignment,
} from './receipts.js';

const GRANTED = ['Enum', 'ProductPurchaseDecision', 'PurchaseGranted'];
const NOT_PROCESSED = ['Enum', 'ProductPurchaseDecision', 'NotProcessedYet'];

const HANDLER_EXAMPLE = `local MarketplaceService = game:GetService("MarketplaceService")
local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")

local purchaseHistory = DataStoreService:GetDataStore("PurchaseHistory")

-- One handler per product id. Each returns true once the item is granted.
local productHandlers: { [number]: (player: Player) -> boolean } = {
\t-- [123456789] = function(player) ... return true end,
}

local function processReceipt(receiptInfo)
\tlocal player = Players:GetPlayerByUserId(receiptInfo.PlayerId)
\tif not player then
\t\t-- The player left; Roblox will retry when they rejoin.
\t\treturn Enum.ProductPurchaseDecision.NotProcessedYet
\tend

\tlocal handler = productHandlers[receiptInfo.ProductId]
\tif not handler then
\t\twarn("No handler for product", receiptInfo.ProductId)
\t\treturn Enum.ProductPurchaseDecision.NotProcessedYet
\tend

\t-- Record the purchase id so a repeated callback cannot grant twice.
\tlocal ok, result = pcall(function()
\t\treturn purchaseHistory:UpdateAsync(receiptInfo.PurchaseId, function(alreadyGranted)
\t\t\tif alreadyGranted then
\t\t\t\treturn true
\t\t\tend
\t\t\tif not handler(player) then
\t\t\t\treturn nil -- abort the write; the purchase is retried
\t\t\tend
\t\t\treturn true
\t\tend)
\tend)

\tif ok and result then
\t\treturn Enum.ProductPurchaseDecision.PurchaseGranted
\tend
\treturn Enum.ProductPurchaseDecision.NotProcessedYet
end

-- Assign exactly once, from a single server Script.
MarketplaceService.ProcessReceipt = processReceipt`;

function allAssignments(scripts: AnalyzedScript[]): ReceiptAssignment[] {
  return scripts.flatMap((script) => findReceiptAssignments(script));
}

function active(assignment: ReceiptAssignment): boolean {
  return !assignment.script.script.disabled && assignment.script.script.side !== 'client';
}

export const missingReceiptHandler: Rule = {
  id: 'monetization.process-receipt.missing',
  version: 1,
  category: 'monetization',
  title: 'Developer products are sold but no purchase handler is set',
  description:
    'The game prompts developer product purchases but no enabled server script assigns MarketplaceService.ProcessReceipt.',
  run({ scripts }) {
    const prompts = scripts.flatMap((script) =>
      findCalls(script.tokens, 'PromptProductPurchase').map((call) => ({ script, call })),
    );
    if (prompts.length === 0) {
      return [];
    }
    const assignments = allAssignments(scripts);
    if (assignments.some(active)) {
      return [];
    }
    const disabledOnly = assignments.some(
      (a) => a.script.script.disabled && a.script.script.side !== 'client',
    );
    const first = prompts[0];
    const where = [...new Set(prompts.map((p) => p.script.script.path))];
    return [
      makeFinding(this, {
        severity: 'critical',
        confidence: assignments.length === 0 ? 'high' : 'medium',
        title: this.title,
        message: disabledOnly
          ? `PromptProductPurchase is called in ${where.length} script(s), but the only ProcessReceipt handler is in a disabled script.`
          : `PromptProductPurchase is called in ${where.length} script(s) (${where.slice(0, 3).join(', ')}${where.length > 3 ? ', …' : ''}), but no server script assigns MarketplaceService.ProcessReceipt.`,
        impact:
          'Players are charged Robux but never receive what they bought. Roblox leaves the purchase unresolved and redelivers it later, but with no handler it is never granted.',
        key: 'missing',
        ...(first
          ? { at: { script: first.script, token: first.script.tokens[first.call.index] } }
          : {}),
        recommendation: {
          summary: 'Add a single ProcessReceipt handler in a server Script.',
          steps: [
            'Create one Script in ServerScriptService that owns all developer product purchases.',
            'Look up the product by receiptInfo.ProductId and grant it to the player.',
            'Return PurchaseGranted only after the grant is saved; otherwise return NotProcessedYet so Roblox retries.',
            'Record receiptInfo.PurchaseId so the same purchase is never granted twice.',
          ],
          example: HANDLER_EXAMPLE,
        },
      }),
    ];
  },
};

export const multipleReceiptHandlers: Rule = {
  id: 'monetization.process-receipt.multiple',
  version: 1,
  category: 'monetization',
  title: 'ProcessReceipt is assigned more than once',
  description:
    'Only one ProcessReceipt callback can be active; later assignments replace earlier ones.',
  run({ scripts }) {
    const assignments = allAssignments(scripts).filter(active);
    if (assignments.length < 2) {
      return [];
    }
    const paths = assignments.map((a) => a.script.script.path);
    return assignments.map((assignment, index) =>
      makeFinding(this, {
        severity: 'high',
        confidence: 'high',
        title: this.title,
        message: `ProcessReceipt is assigned in ${assignments.length} places (${[...new Set(paths)].join(', ')}). This is assignment ${index + 1}.`,
        impact:
          'Whichever script runs last wins. Purchases that the other handlers were meant to process are never granted, and which handler wins can change between servers.',
        key: `${assignment.script.script.path}#${index}`,
        at: { script: assignment.script, token: assignment.script.tokens[assignment.tokenIndex] },
        recommendation: {
          summary: 'Merge the handlers into one ProcessReceipt that dispatches by product id.',
          steps: [
            'Keep one assignment in a single server Script (Roblox allows the callback to be set once, by one server script).',
            'Move each product’s grant logic into a table keyed by ProductId.',
            'Remove the other assignments.',
          ],
          example: HANDLER_EXAMPLE,
        },
      }),
    );
  },
};

export const clientReceiptHandler: Rule = {
  id: 'monetization.process-receipt.client',
  version: 1,
  category: 'monetization',
  title: 'ProcessReceipt is assigned on the client',
  description: 'ProcessReceipt only works on the server. A client assignment never runs.',
  run({ scripts }) {
    return allAssignments(scripts)
      .filter((a) => a.script.script.side === 'client')
      .map((assignment) =>
        makeFinding(this, {
          severity: 'high',
          confidence: 'high',
          title: this.title,
          message: `${assignment.script.script.path} (${assignment.script.script.className}) assigns MarketplaceService.ProcessReceipt.`,
          impact:
            'Roblox only calls ProcessReceipt on the server, so this handler never runs and purchases it was meant to grant are lost.',
          key: assignment.script.script.path,
          at: { script: assignment.script, token: assignment.script.tokens[assignment.tokenIndex] },
          recommendation: {
            summary: 'Move the handler to a server Script.',
            steps: [
              'Move the grant logic into a Script in ServerScriptService.',
              'Have the client only call PromptProductPurchase; never grant items from a LocalScript.',
            ],
          },
        }),
      );
  },
};

export const receiptNeverGranted: Rule = {
  id: 'monetization.process-receipt.never-granted',
  version: 1,
  category: 'monetization',
  title: 'Purchase handler never returns PurchaseGranted',
  description:
    'A ProcessReceipt handler that never returns PurchaseGranted leaves every purchase unfinished.',
  run({ scripts }) {
    return allAssignments(scripts)
      .filter((a) => a.handler !== null && active(a))
      .filter((a) => a.handler && !handlerContains(a.script, a.handler, GRANTED))
      .map((assignment) =>
        makeFinding(this, {
          severity: 'critical',
          confidence: 'medium',
          title: this.title,
          message: `The ProcessReceipt handler in ${assignment.script.script.path} has no path that returns Enum.ProductPurchaseDecision.PurchaseGranted.`,
          impact:
            'Roblox treats every purchase as unresolved and delivers it again, so the handler runs repeatedly and the item can be granted many times while the purchase never completes.',
          key: assignment.script.script.path,
          at: { script: assignment.script, token: assignment.script.tokens[assignment.tokenIndex] },
          recommendation: {
            summary: 'Return PurchaseGranted after the item has been granted and saved.',
            steps: [
              'Grant the item, then persist the grant.',
              'Return Enum.ProductPurchaseDecision.PurchaseGranted when both succeed.',
              'Return NotProcessedYet when anything fails.',
            ],
            example: HANDLER_EXAMPLE,
          },
        }),
      );
  },
};

export const receiptWithoutRetry: Rule = {
  id: 'monetization.process-receipt.no-retry-path',
  version: 1,
  category: 'monetization',
  title: 'Purchase handler cannot ask Roblox to retry',
  description:
    'The handler never returns NotProcessedYet, so failures are reported to Roblox as success.',
  run({ scripts }) {
    return allAssignments(scripts)
      .filter((a) => a.handler !== null && active(a))
      .filter(
        (a) =>
          a.handler &&
          handlerContains(a.script, a.handler, GRANTED) &&
          !handlerContains(a.script, a.handler, NOT_PROCESSED),
      )
      .map((assignment) =>
        makeFinding(this, {
          severity: 'high',
          confidence: 'medium',
          title: this.title,
          message: `The ProcessReceipt handler in ${assignment.script.script.path} returns PurchaseGranted but never NotProcessedYet.`,
          impact:
            'If the player leaves mid-purchase or saving fails, the purchase is still marked granted. The player paid and lost the item, and Roblox will not retry.',
          key: assignment.script.script.path,
          at: { script: assignment.script, token: assignment.script.tokens[assignment.tokenIndex] },
          recommendation: {
            summary: 'Return NotProcessedYet whenever the grant cannot be confirmed.',
            steps: [
              'Return NotProcessedYet when Players:GetPlayerByUserId returns nil.',
              'Wrap the grant and save in pcall and return NotProcessedYet if it fails.',
            ],
            example: HANDLER_EXAMPLE,
          },
        }),
      );
  },
};

export const receiptNotIdempotent: Rule = {
  id: 'monetization.process-receipt.not-idempotent',
  version: 1,
  category: 'monetization',
  title: 'Purchase handler does not track PurchaseId',
  description:
    'Roblox can deliver the same receipt more than once. Handlers should record PurchaseId.',
  run({ scripts }) {
    return allAssignments(scripts)
      .filter((a) => a.handler !== null && active(a))
      .filter((a) => a.handler && !handlerMentions(a.script, a.handler, 'PurchaseId'))
      .map((assignment) =>
        makeFinding(this, {
          severity: 'medium',
          confidence: 'medium',
          title: this.title,
          message: `The ProcessReceipt handler in ${assignment.script.script.path} never reads receiptInfo.PurchaseId.`,
          impact:
            'Roblox may call the handler again for a purchase it already granted (for example after a server shutdown). Without a record of PurchaseId the player can receive the item twice, which inflates your economy.',
          key: assignment.script.script.path,
          at: { script: assignment.script, token: assignment.script.tokens[assignment.tokenIndex] },
          recommendation: {
            summary: 'Store each PurchaseId and skip receipts that were already granted.',
            steps: [
              'Use a DataStore keyed by PurchaseId (UpdateAsync makes the check-and-set atomic).',
              'Return PurchaseGranted immediately for a PurchaseId that is already recorded.',
            ],
            example: HANDLER_EXAMPLE,
          },
        }),
      );
  },
};

export const clientOnlyGamePassCheck: Rule = {
  id: 'monetization.game-pass.client-only-check',
  version: 1,
  category: 'monetization',
  title: 'Game pass ownership is only checked on the client',
  description: 'Perks granted from client-side ownership checks can be unlocked by exploiters.',
  run({ scripts }) {
    const checks = scripts.flatMap((script) =>
      findCalls(script.tokens, 'UserOwnsGamePassAsync').map((call) => ({ script, call })),
    );
    if (checks.length === 0) {
      return [];
    }
    if (checks.some((c) => c.script.script.side !== 'client' && !c.script.script.disabled)) {
      return [];
    }
    const first = checks[0];
    return [
      makeFinding(this, {
        severity: 'medium',
        confidence: 'medium',
        title: this.title,
        message: `UserOwnsGamePassAsync is called ${checks.length} time(s), only from client scripts.`,
        impact:
          'Exploiters control their own client. If the perk itself (speed, items, currency multipliers) is applied from a LocalScript, it can be unlocked without buying the pass.',
        key: 'client-only',
        ...(first
          ? { at: { script: first.script, token: first.script.tokens[first.call.index] } }
          : {}),
        recommendation: {
          summary: 'Check ownership on the server and apply perks there.',
          steps: [
            'Call MarketplaceService:UserOwnsGamePassAsync from a server Script on PlayerAdded.',
            'Handle PromptGamePassPurchaseFinished on the server to grant immediately after purchase.',
            'Keep client checks only for cosmetic UI.',
          ],
        },
      }),
    ];
  },
};

export const MONETIZATION_RULES: Rule[] = [
  missingReceiptHandler,
  multipleReceiptHandlers,
  clientReceiptHandler,
  receiptNeverGranted,
  receiptWithoutRetry,
  receiptNotIdempotent,
  clientOnlyGamePassCheck,
];
