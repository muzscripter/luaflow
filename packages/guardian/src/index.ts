export { lex, type Token, type TokenKind } from './luau/lexer.js';
export {
  LIMITS,
  UnsupportedProjectError,
  type InstanceNode,
  type ProjectFormat,
  type ProjectSnapshot,
  type ScriptClass,
  type ScriptSide,
  type SourceScript,
} from './model.js';
export { parseRobloxXml, looksLikeBinaryRoblox } from './parse/rbxlx.js';
export {
  parseStudioSnapshot,
  type StudioScript,
  type StudioSnapshotInput,
} from './parse/studio.js';
export { parseLuauFiles, normalizeUploadPath, type UploadedFile } from './parse/luau-files.js';
export {
  SEVERITY_ORDER,
  maskSecrets,
  type Category,
  type Confidence,
  type Finding,
  type Recommendation,
  type RuleMeta,
  type Severity,
  type SourceLocation,
} from './findings.js';
export type { ProjectInventory } from './inventory.js';
export { findPlaybookSignals, type PlaybookSignal } from './playbook-signals.js';
export {
  ENGINE_VERSION,
  RULES,
  runAudit,
  summarize,
  type AuditReport,
  type AuditSummary,
  type RuleError,
} from './engine.js';
