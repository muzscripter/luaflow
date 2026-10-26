import type { AiReviewCategory, AiReviewCheckDto } from '@luaflow/contracts';

const check = (id: string, category: AiReviewCategory, title: string, lookFor: string) => ({
  id,
  category,
  title,
  lookFor,
});

/**
 * What the AI review looks for. Guardian's rules catch the patterns a parser can prove; these
 * need reading the code the way a reviewer would: what a handler trusts, what a save can lose,
 * what grows without bound. The model may only report against an id from this list.
 */
export const AI_REVIEW_CHECKS = [
  // Exploits and trust
  check(
    'security.trusts-client-values',
    'security',
    'Server trusts a value the client sent',
    'A RemoteEvent/RemoteFunction handler uses a price, amount, damage, item id, position, target player or cooldown from the client without checking it against server state.',
  ),
  check(
    'security.unchecked-remote-args',
    'security',
    'Remote arguments are not type-checked',
    'A handler indexes, compares or does arithmetic on client arguments without typeof/typeof-like checks, so a crafted table, NaN, inf or huge string can error or bypass logic.',
  ),
  check(
    'security.no-rate-limit',
    'security',
    'Expensive remote has no rate limit',
    'A remote handler that saves, spawns, grants, or does heavy work can be spammed: no per-player cooldown or token bucket.',
  ),
  check(
    'security.client-authority',
    'security',
    'Game state decided on the client',
    'Currency, inventory, hits, kills, purchases or progression decided in a LocalScript and reported to the server as a result instead of an intent.',
  ),
  check(
    'security.admin-check-weak',
    'security',
    'Weak admin or permission check',
    'Admin or moderator power gated by a name check, a client-side check, a value the client can change, or a remote any player can fire.',
  ),
  check(
    'security.remote-code-loading',
    'security',
    'Code loaded from outside the place',
    'loadstring, require(assetId) or HttpService responses that become code or behaviour, including third-party modules pulled by id.',
  ),
  check(
    'security.secret-in-replicated',
    'security',
    'Secret readable by clients',
    'API keys, webhook URLs or admin lists in ReplicatedStorage, ReplicatedFirst, StarterPlayer, workspace or any LocalScript or ModuleScript the client can require.',
  ),
  check(
    'security.teleport-data-trusted',
    'security',
    'Teleport or join data trusted',
    'GetJoinData/TeleportData or player attributes used to grant items or currency without server-side verification.',
  ),
  check(
    'security.server-yields-on-client',
    'security',
    'Server waits on a client',
    'InvokeClient, or a server flow that waits for a client reply, letting one exploiter hang or crash the thread.',
  ),
  // Data and saves
  check(
    'data.no-session-lock',
    'data',
    'Player save has no session lock',
    'Player data loaded and saved without a session lock (UpdateAsync with a lock field, MemoryStore lock, or a library like ProfileStore), so joining a second server can overwrite newer data.',
  ),
  check(
    'data.setasync-overwrite',
    'data',
    'SetAsync overwrites player data',
    'SetAsync used for data that can change on two servers, instead of UpdateAsync that reads the current value first.',
  ),
  check(
    'data.no-retry',
    'data',
    'Save or load has no retry',
    'DataStore calls without pcall, without retry with backoff, or that kick or wipe the player on the first failure instead of retrying and refusing to save over unloaded data.',
  ),
  check(
    'data.save-unloaded',
    'data',
    'Can save before data loaded',
    'PlayerRemoving or autosave can write defaults over real data when the load failed or has not finished.',
  ),
  check(
    'data.no-bindtoclose',
    'data',
    'Shutdown does not wait for saves',
    'No game:BindToClose that waits for every pending save, so data is lost when a server shuts down or updates.',
  ),
  check(
    'data.save-too-often',
    'data',
    'Saves too often for the budget',
    'Writing on every change, in loops, or for every player at once, which runs into DataStore request budgets and throttling.',
  ),
  check(
    'data.outdated-api',
    'data',
    'Outdated data store usage',
    'Legacy patterns: DataStore2 with old saving methods, GetDataStore with a scope argument for new data, IncrementAsync on tables, key built from player Name, or missing versioning/metadata on new code.',
  ),
  check(
    'data.size-limit',
    'data',
    'Saved value can outgrow the limit',
    'Unbounded tables (logs, history, every item ever) saved per key that can pass the 4 MB value limit.',
  ),
  // Monetization
  check(
    'monetization.receipt-handling',
    'monetization',
    'ProcessReceipt is unsafe',
    'ProcessReceipt that grants before saving, returns PurchaseGranted when the save failed, never returns NotProcessedYet, or does not record PurchaseId to stop double grants.',
  ),
  check(
    'monetization.gamepass-cache',
    'monetization',
    'Game pass ownership checked badly',
    'UserOwnsGamePassAsync called without pcall, every frame or every use with no cache, or ownership trusted from the client.',
  ),
  // Network
  check(
    'network.remote-spam',
    'network',
    'Remote fired too often',
    'FireServer/FireClient/FireAllClients from Heartbeat, RenderStepped, Changed or tight loops, a common cause of high packet receives.',
  ),
  check(
    'network.large-payloads',
    'network',
    'Large data sent over remotes',
    'Whole inventories, maps or tables re-sent on every change instead of deltas; strings or tables that can grow without bound.',
  ),
  check(
    'network.should-be-unreliable',
    'network',
    'Cosmetic updates use reliable remotes',
    'High-frequency cosmetic or positional updates sent with RemoteEvent where UnreliableRemoteEvent fits.',
  ),
  check(
    'network.replication-churn',
    'network',
    'Constant replication from the server',
    'Server changing properties or attributes of many replicated instances every frame (position, size, values) that clients could animate locally.',
  ),
  // Memory
  check(
    'memory.connection-leak',
    'memory',
    'Connections never disconnected',
    'Connections made per player, per character, per round or per tool that are never disconnected, so server memory grows with uptime.',
  ),
  check(
    'memory.player-table-leak',
    'memory',
    'Per-player data never cleared',
    'Tables keyed by player or UserId that are filled on join and never cleared on PlayerRemoving.',
  ),
  check(
    'memory.instance-leak',
    'memory',
    'Instances created and never destroyed',
    'Parts, effects, sounds, clones or UI created repeatedly without Destroy or Debris, or parented to nil and kept in a table.',
  ),
  check(
    'memory.unbounded-cache',
    'memory',
    'Cache or log grows forever',
    'Arrays, caches or histories appended to over the server lifetime with no cap or eviction.',
  ),
  check(
    'memory.thread-leak',
    'memory',
    'Threads that never end',
    'task.spawn/coroutine/while loops started per player or per event that keep running after the player or object is gone.',
  ),
  // Stability and crashes
  check(
    'stability.unprotected-yield',
    'stability',
    'Web call can break a whole flow',
    'HttpService, DataStore, MarketplaceService, TeleportService or other web calls without pcall in join, round or purchase flows, so one failure stops setup for that player or the server.',
  ),
  check(
    'stability.client-memory',
    'stability',
    'Client memory pressure',
    'LocalScripts that clone large models, preload everything, or keep effects and UI around, which raises out-of-memory crashes on phones.',
  ),
  check(
    'stability.infinite-wait',
    'stability',
    'Can wait forever',
    'WaitForChild without timeout on things that may never exist, or loops waiting on a condition that can stay false, leaving scripts stuck.',
  ),
  check(
    'stability.error-in-loop',
    'stability',
    'One error stops a main loop',
    'A game loop (rounds, spawners, autosave) where one error kills the loop for the rest of the server life.',
  ),
  // Performance
  check(
    'performance.deprecated-scheduling',
    'performance',
    'Deprecated wait, spawn or delay',
    'wait(), spawn(), delay() or while true do wait() loops where task.wait/task.spawn/task.delay or events fit.',
  ),
  check(
    'performance.heavy-per-frame',
    'performance',
    'Heavy work every frame',
    'GetDescendants, FindFirstChild chains, raycasts over many parts, table rebuilds or Instance.new inside Heartbeat/RenderStepped/Stepped.',
  ),
  check(
    'performance.polling',
    'performance',
    'Polling instead of events',
    'Loops checking a value or distance on a timer where a Changed/Touched/attribute signal or a spatial query would do.',
  ),
] as const satisfies readonly AiReviewCheckDto[];

export type AiReviewCheckId = (typeof AI_REVIEW_CHECKS)[number]['id'];

export const AI_REVIEW_CHECK_IDS = AI_REVIEW_CHECKS.map((c) => c.id) as [
  AiReviewCheckId,
  ...AiReviewCheckId[],
];

const BY_ID = new Map<string, (typeof AI_REVIEW_CHECKS)[number]>(
  AI_REVIEW_CHECKS.map((c) => [c.id, c]),
);

export function checkById(id: string) {
  return BY_ID.get(id);
}
