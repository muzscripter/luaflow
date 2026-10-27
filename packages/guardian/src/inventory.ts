import type { AnalyzedScript } from './findings.js';
import { findCalls, isSymbol } from './luau/analysis.js';
import type { ProjectSnapshot } from './model.js';
import { findPlaybookSignals, type PlaybookSignal } from './playbook-signals.js';
import { findReceiptAssignments, literalIdArguments } from './rules/receipts.js';

/** Facts about the project that the report shows alongside findings. */
export interface ProjectInventory {
  instanceCount: number;
  scripts: {
    total: number;
    server: number;
    client: number;
    modules: number;
    disabled: number;
    linesOfCode: number;
  };
  monetization: {
    developerProductIds: string[];
    gamePassIds: string[];
    receiptHandlers: { scriptPath: string; line: number }[];
    promptsProductPurchase: boolean;
  };
  remotes: { name: string; className: string; path: string }[];
  /** Hostnames referenced in HttpService request URLs. */
  externalHosts: string[];
  /** What the code shows about the playbook's questions about the game (yes-only). */
  playbook: PlaybookSignal[];
}

const REMOTE_CLASSES = new Set([
  'RemoteEvent',
  'RemoteFunction',
  'UnreliableRemoteEvent',
  'BindableEvent',
]);
const MAX_LIST = 200;

function hostsIn(script: AnalyzedScript): string[] {
  const hosts: string[] = [];
  const usesHttp = script.tokens.some((t) => t.value === 'HttpService');
  if (!usesHttp) {
    return hosts;
  }
  for (const token of script.tokens) {
    if (token.kind !== 'string' || !/^https?:\/\//i.test(token.value)) {
      continue;
    }
    try {
      hosts.push(new URL(token.value).hostname.toLowerCase());
    } catch {
      // Not a full URL (often a prefix concatenated later); ignore.
    }
  }
  return hosts;
}

export function buildInventory(
  project: ProjectSnapshot,
  scripts: AnalyzedScript[],
): ProjectInventory {
  const productIds = new Set<string>();
  const passIds = new Set<string>();
  const handlers: ProjectInventory['monetization']['receiptHandlers'] = [];
  let prompts = false;
  const hosts = new Set<string>();

  for (const script of scripts) {
    for (const { id } of literalIdArguments(script, 'PromptProductPurchase', 1)) {
      productIds.add(id);
    }
    for (const { id } of literalIdArguments(script, 'PromptGamePassPurchase', 1)) {
      passIds.add(id);
    }
    for (const { id } of literalIdArguments(script, 'UserOwnsGamePassAsync', 1)) {
      passIds.add(id);
    }
    if (findCalls(script.tokens, 'PromptProductPurchase').length > 0) {
      prompts = true;
    }
    for (const assignment of findReceiptAssignments(script)) {
      handlers.push({
        scriptPath: script.script.path,
        line: script.tokens[assignment.tokenIndex]?.line ?? 1,
      });
    }
    // `ProductId == 123` comparisons inside receipt handlers are also product ids.
    const { tokens } = script;
    for (let i = 0; i < tokens.length - 2; i++) {
      if (
        tokens[i]?.value === 'ProductId' &&
        isSymbol(tokens[i + 1], '==') &&
        tokens[i + 2]?.kind === 'number' &&
        /^\d{3,20}$/.test(tokens[i + 2]?.value ?? '')
      ) {
        productIds.add(tokens[i + 2]?.value ?? '');
      }
    }
    for (const host of hostsIn(script)) {
      hosts.add(host);
    }
  }

  const all = project.scripts;
  return {
    instanceCount: project.instances.length,
    scripts: {
      total: all.length,
      server: all.filter((s) => s.className !== 'ModuleScript' && s.side === 'server').length,
      client: all.filter((s) => s.className !== 'ModuleScript' && s.side === 'client').length,
      modules: all.filter((s) => s.className === 'ModuleScript').length,
      disabled: all.filter((s) => s.disabled).length,
      linesOfCode: scripts.reduce((sum, s) => sum + (s.script.source ? s.lines.length : 0), 0),
    },
    monetization: {
      developerProductIds: [...productIds].sort().slice(0, MAX_LIST),
      gamePassIds: [...passIds].sort().slice(0, MAX_LIST),
      receiptHandlers: handlers.slice(0, MAX_LIST),
      promptsProductPurchase: prompts,
    },
    remotes: project.instances
      .filter((node) => REMOTE_CLASSES.has(node.className) && node.className !== 'BindableEvent')
      .slice(0, MAX_LIST)
      .map((node) => ({ name: node.name, className: node.className, path: node.path })),
    externalHosts: [...hosts].sort().slice(0, MAX_LIST),
    playbook: findPlaybookSignals(scripts),
  };
}
