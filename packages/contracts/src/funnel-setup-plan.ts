import type { FunnelDefinition, FunnelResultDto } from './analytics-query.js';
import {
  FUNNEL_STEP_KEYS,
  JOURNEY_FUNNEL,
  JOURNEY_STEPS,
  JOURNEY_WINDOW_HOURS,
  type FunnelSetupChoice,
  type FunnelSetupPlanDto,
  type FunnelSetupStep,
  type FunnelSetupWarning,
  type FunnelStepKey,
  type ScriptEdit,
  type SetupRouteOption,
  type SetupFunnelStatusDto,
  type SetupSignals,
  type StepPlacement,
} from './funnel-setup.js';
import {
  bodyIndent,
  coreScore,
  countOccurrences,
  findHandlers,
  findPurchaseHandler,
  findSdk,
  isServerScript,
  linesOf,
  luaString,
  receiptUntracked,
  requireFor,
  requireVariable,
  rewardScore,
  trackedFunnelSteps,
  usesOtherAnalytics,
  type Handler,
  type PurchaseHandler,
  type SetupScript,
} from './funnel-setup-scan.js';
import { isNewerVersion, RELEASES } from './releases.js';

export type { SetupScript } from './funnel-setup-scan.js';

const MAX_PLACEMENTS = 3;
const SDK_VAR = 'ShipLua';

export interface PlanInput {
  scripts: SetupScript[];
  signals: SetupSignals;
  /** game.PlaceId > 0: an unpublished place sends no live events. */
  published: boolean;
  latestSdk?: string;
}

function eventName(key: FunnelStepKey): string {
  return `${JOURNEY_FUNNEL}:${JOURNEY_STEPS[key].event}`;
}

function trackCall(variable: string, player: string, key: FunnelStepKey): string {
  const step = JOURNEY_STEPS[key];
  return `${variable}:TrackFunnelStep(${player}, ${luaString(JOURNEY_FUNNEL)}, ${step.order}, ${luaString(step.event)})`;
}

/** How one script reaches the SDK: its own local, or a require line added at the top. */
function sdkAccess(
  script: SetupScript,
  requireExpression: string,
): { variable: string; edits: ScriptEdit[] } {
  const loaded = requireVariable(script.source);
  if (loaded) return { variable: loaded.name, edits: [] };
  const lines = linesOf(script.source);
  // Luau directives (--!strict) must stay first, so the require goes under them.
  let last = -1;
  while (last + 1 < lines.length && /^--!/.test(lines[last + 1] ?? '')) last += 1;
  const text = `local ${SDK_VAR} = ${requireExpression} -- added by shipLua`;
  const directive = last >= 0 ? (lines[last] ?? '') : '';
  const edit: ScriptEdit =
    last >= 0 && countOccurrences(script.source, directive) === 1
      ? {
          id: `require:${script.path}`,
          scriptPath: script.path,
          op: 'insert_after',
          anchor: directive,
          text,
          className: null,
          parentPath: null,
          name: null,
          summary: `Load the shipLua SDK in ${script.path}.`,
        }
      : {
          id: `require:${script.path}`,
          scriptPath: script.path,
          op: 'prepend',
          anchor: null,
          text,
          className: null,
          parentPath: null,
          name: null,
          summary: `Load the shipLua SDK in ${script.path}.`,
        };
  return { variable: SDK_VAR, edits: [edit] };
}

function insertAfter(
  id: string,
  script: SetupScript,
  anchor: string,
  text: string,
  summary: string,
): ScriptEdit {
  return {
    id,
    scriptPath: script.path,
    op: 'insert_after',
    anchor,
    text,
    className: null,
    parentPath: null,
    name: null,
    summary,
  };
}

function handlerPlacement(
  handler: Handler,
  key: FunnelStepKey,
  requireExpression: string,
  confidence: StepPlacement['confidence'],
): StepPlacement | null {
  if (countOccurrences(handler.script.source, handler.header) !== 1) return null;
  const lines = linesOf(handler.script.source);
  const indent = bodyIndent(lines, handler.line);
  const access = sdkAccess(handler.script, requireExpression);
  const step = JOURNEY_STEPS[key];
  const text = `${indent}${trackCall(access.variable, handler.player, key)} -- shipLua funnel step ${step.order}`;
  const what =
    handler.kind === 'remote'
      ? `When a player fires ${handler.name}`
      : handler.kind === 'prompt'
        ? `When a player uses the ${handler.name} prompt`
        : handler.kind === 'click'
          ? `When a player clicks ${handler.name}`
          : `When ${handler.name} runs for a player`;
  return {
    id: `${key}:${handler.script.path}:${handler.line + 1}`,
    label: what,
    scriptPath: handler.script.path,
    line: handler.line + 1,
    confidence,
    edits: [
      ...access.edits,
      insertAfter(
        `${key}:${handler.script.path}:${handler.line + 1}`,
        handler.script,
        handler.header,
        text,
        `Count "${step.label.toLowerCase()}" in ${handler.script.path} line ${handler.line + 1}.`,
      ),
    ],
  };
}

function confidenceOf(score: number): StepPlacement['confidence'] {
  return score >= 3 ? 'high' : score === 2 ? 'medium' : 'low';
}

function ranked(
  handlers: Handler[],
  score: (h: Handler) => number,
  skip: Set<Handler>,
): { handler: Handler; score: number }[] {
  return handlers
    .filter((handler) => !skip.has(handler))
    .map((handler) => ({ handler, score: score(handler) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
}

function createScript(
  key: FunnelStepKey,
  name: string,
  source: string,
  summary: string,
): StepPlacement {
  return {
    id: `${key}:new:${name}`,
    label: `A new script, ServerScriptService.${name}`,
    scriptPath: `ServerScriptService.${name}`,
    line: null,
    confidence: 'high',
    edits: [
      {
        id: `${key}:new:${name}`,
        scriptPath: `ServerScriptService.${name}`,
        op: 'create_script',
        anchor: null,
        text: source,
        className: 'Script',
        parentPath: 'ServerScriptService',
        name,
        summary,
      },
    ],
  };
}

export function joinScript(requireExpression: string): string {
  return `-- Added by shipLua: funnel step 1, a player joins. Safe to delete.
local Players = game:GetService("Players")
local ${SDK_VAR} = ${requireExpression}

local function joined(player: Player)
	${trackCall(SDK_VAR, 'player', 'join')}
end

Players.PlayerAdded:Connect(joined)
for _, player in Players:GetPlayers() do
	task.spawn(joined, player)
end
`;
}

export function returnScript(requireExpression: string): string {
  return `-- Added by shipLua: funnel step 5, a player comes back 24 to 48 hours after the first visit.
-- Remembers each player's first visit in the DataStore "shipLuaJourney". Safe to delete.
local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")
local ${SDK_VAR} = ${requireExpression}

local DAY = 24 * 60 * 60
local opened, store = pcall(function()
	return DataStoreService:GetDataStore("shipLuaJourney")
end)

local function check(player: Player)
	if not opened then
		return
	end
	local now = os.time()
	local returned = false
	pcall(function()
		store:UpdateAsync("first_" .. player.UserId, function(saved)
			returned = false
			if type(saved) ~= "table" then
				return { first = now }
			end
			local first = tonumber(saved.first) or now
			if not saved.d1 and now - first >= DAY and now - first < 2 * DAY then
				returned = true
				return { first = first, d1 = true }
			end
			return nil
		end)
	end)
	if returned then
		${trackCall(SDK_VAR, 'player', 'd1_return')}
	end
end

Players.PlayerAdded:Connect(check)
for _, player in Players:GetPlayers() do
	task.spawn(check, player)
end
`;
}

function purchasePlacements(
  handler: PurchaseHandler,
  requireExpression: string,
): { step: StepPlacement | null; fix: StepPlacement | null } {
  const { script } = handler;
  if (countOccurrences(script.source, handler.header) !== 1) return { step: null, fix: null };
  const lines = linesOf(script.source);
  const indent = bodyIndent(lines, handler.line);
  const access = sdkAccess(script, requireExpression);
  const where = `${script.path} line ${handler.line + 1}`;
  if (handler.kind === 'gamepass') {
    const text = `${indent}if ${handler.purchased} then ${trackCall(access.variable, handler.player ?? 'player', 'first_purchase')} end -- shipLua funnel step 4`;
    return {
      fix: null,
      step: {
        id: `first_purchase:${script.path}:${handler.line + 1}`,
        label: 'When a game pass purchase finishes',
        scriptPath: script.path,
        line: handler.line + 1,
        confidence: 'medium',
        edits: [
          ...access.edits,
          insertAfter(
            `first_purchase:${script.path}:${handler.line + 1}`,
            script,
            handler.header,
            text,
            `Count a first purchase in ${where}.`,
          ),
        ],
      },
    };
  }
  const receipt = handler.receipt ?? 'receiptInfo';
  const stepText = [
    `${indent}do -- shipLua funnel step 4`,
    `${indent}\tlocal buyer = game:GetService("Players"):GetPlayerByUserId(${receipt}.PlayerId)`,
    `${indent}\tif buyer then`,
    `${indent}\t\t${trackCall(access.variable, 'buyer', 'first_purchase')}`,
    `${indent}\tend`,
    `${indent}end`,
  ].join('\n');
  const step: StepPlacement = {
    id: `first_purchase:${script.path}:${handler.line + 1}`,
    label: 'When Roblox calls ProcessReceipt for a developer product',
    scriptPath: script.path,
    line: handler.line + 1,
    confidence: 'high',
    edits: [
      ...access.edits,
      insertAfter(
        `first_purchase:${script.path}:${handler.line + 1}`,
        script,
        handler.header,
        stepText,
        `Count a first purchase in ${where}.`,
      ),
    ],
  };
  const fix: StepPlacement | null = handler.tracksReceipt
    ? null
    : {
        id: `purchase_fix:${script.path}:${handler.line + 1}`,
        label: 'Record each developer product purchase once, by its PurchaseId',
        scriptPath: script.path,
        line: handler.line + 1,
        confidence: 'high',
        edits: [
          ...access.edits,
          insertAfter(
            `purchase_fix:${script.path}:${handler.line + 1}`,
            script,
            handler.header,
            `${indent}${access.variable}:TrackDeveloperProduct(${receipt}) -- shipLua: counts each receipt once by its PurchaseId`,
            `Record purchases in ${where}, so a receipt Roblox sends twice counts once.`,
          ),
        ],
      };
  return { step, fix };
}

function snippetFor(key: FunnelStepKey, requireExpression: string): string {
  if (key === 'join') return joinScript(requireExpression);
  if (key === 'd1_return') return returnScript(requireExpression);
  const player = key === 'first_purchase' ? 'buyer' : 'player';
  const where =
    key === 'core_action'
      ? 'where the player first does the main thing (swings, mines, clicks)'
      : key === 'first_reward'
        ? 'where the player receives coins, an item or a level'
        : 'in ProcessReceipt, after you look up the buyer with GetPlayerByUserId(receiptInfo.PlayerId)';
  return `-- Put this in a server script ${where}:
local ${SDK_VAR} = ${requireExpression}
${trackCall(SDK_VAR, player, key)}
`;
}

/** Recommended first; exactly one is recommended. */
export function setupRoutes(signals: SetupSignals): SetupRouteOption[] {
  const fileSynced = signals.fileSync !== 'none';
  const options: SetupRouteOption[] = [];
  const add = (route: SetupRouteOption['route'], label: string, detail: string) =>
    options.push({ route, label, detail, recommended: false });
  if (fileSynced) {
    add(
      'rojo_files',
      'Patch your project files',
      'Your code lives in files, so edits made in Studio would be overwritten on the next sync. Run "shiplua setup funnel" in the project folder, or ask your AI tool through shipLua MCP.',
    );
  }
  add(
    'studio_plugin',
    'Apply in Studio',
    'The shipLua plugin shows every edit first and applies it after you press Approve. One Ctrl+Z undoes the whole setup.',
  );
  if (signals.wally) {
    add(
      'wally',
      'Install the SDK with Wally',
      'Add shiplua = "shiplua/shiplua@latest" to wally.toml and run wally install; "shiplua update" bumps it for you.',
    );
  }
  add(
    'ai_agent',
    'Let your AI tool do it',
    'Claude Code, Codex or Cursor connected to shipLua MCP runs the same setup and asks you to approve the changes.',
  );
  add(
    'cli',
    'Use the shipLua CLI',
    'Run "shiplua setup funnel" in your project folder. It prints the changes and asks before writing.',
  );
  add(
    'copy_paste',
    'Copy the code yourself',
    'Each step comes with the exact line to paste and where it goes.',
  );
  const pick =
    options.find((option) => option.route === 'rojo_files') ??
    (signals.pluginConnected
      ? options.find((option) => option.route === 'studio_plugin')
      : undefined) ??
    (signals.agentConnected ? options.find((option) => option.route === 'ai_agent') : undefined) ??
    options.find((option) => option.route === 'copy_paste');
  if (pick) pick.recommended = true;
  return [
    ...options.filter((option) => option.recommended),
    ...options.filter((option) => !option.recommended),
  ];
}

/**
 * Proposes the starter funnel for a place: one step per moment, the best places in the code to
 * count each one, the SDK state, the purchase fix, and what to watch out for.
 */
export function planFunnelSetup(input: PlanInput): FunnelSetupPlanDto {
  const latest = input.latestSdk ?? RELEASES.sdk;
  const scripts = input.scripts;
  const server = scripts.filter(isServerScript);
  const sdk = findSdk(scripts);
  const requireExpression = sdk.requireExpression ?? requireFor(sdk.modulePath);
  const sdkState =
    !sdk.modulePath && !sdk.requireExpression
      ? 'missing'
      : sdk.version && isNewerVersion(latest, sdk.version)
        ? 'outdated'
        : sdk.started
          ? 'ready'
          : 'not_started';
  const tracked = trackedFunnelSteps(scripts);
  const handlers = findHandlers(server);
  const purchase = findPurchaseHandler(server);
  const purchaseEdits = purchase
    ? purchasePlacements(purchase, requireExpression)
    : { step: null, fix: null };

  const used = new Set<Handler>();
  const core = ranked(handlers, coreScore, used).slice(0, MAX_PLACEMENTS);
  if (core[0]) used.add(core[0].handler);
  const reward = ranked(handlers, rewardScore, used).slice(0, MAX_PLACEMENTS);

  const placementsFor = (key: FunnelStepKey): StepPlacement[] => {
    switch (key) {
      case 'join':
        return [
          createScript(
            'join',
            'shipLuaJoinStep',
            joinScript(requireExpression),
            'Add a small script that counts each player who joins.',
          ),
        ];
      case 'd1_return':
        return [
          createScript(
            'd1_return',
            'shipLuaReturnStep',
            returnScript(requireExpression),
            'Add a small script that remembers each first visit (DataStore "shipLuaJourney") and counts players who come back the next day.',
          ),
        ];
      case 'core_action':
        return core
          .map((entry) =>
            handlerPlacement(entry.handler, key, requireExpression, confidenceOf(entry.score)),
          )
          .filter((placement): placement is StepPlacement => placement !== null);
      case 'first_reward':
        return reward
          .map((entry) =>
            handlerPlacement(entry.handler, key, requireExpression, confidenceOf(entry.score)),
          )
          .filter((placement): placement is StepPlacement => placement !== null);
      case 'first_purchase':
        return purchaseEdits.step ? [purchaseEdits.step] : [];
    }
  };

  // shipLua's own step scripts, already added by an earlier setup: never create them twice.
  const ownScript: Partial<Record<FunnelStepKey, string>> = {
    join: 'ServerScriptService.shipLuaJoinStep',
    d1_return: 'ServerScriptService.shipLuaReturnStep',
  };
  const paths = new Set(scripts.map((script) => script.path));
  // A step block shipLua added earlier counts as tracked even if its call was edited since.
  const marked = (key: FunnelStepKey): boolean =>
    server.some((script) =>
      script.source.includes(`-- shipLua funnel step ${JOURNEY_STEPS[key].order}`),
    );

  const steps: FunnelSetupStep[] = FUNNEL_STEP_KEYS.map((key) => {
    const step = JOURNEY_STEPS[key];
    const own = ownScript[key];
    const alreadyTracked =
      tracked.has(eventName(key)) || (own !== undefined && paths.has(own)) || marked(key);
    return {
      key,
      order: step.order,
      event: eventName(key),
      label: step.label,
      why: step.why,
      alreadyTracked,
      placements: alreadyTracked ? [] : placementsFor(key),
      snippet: snippetFor(key, requireExpression),
    };
  });

  const warnings: FunnelSetupWarning[] = [];
  if (sdkState === 'missing') {
    warnings.push({
      code: 'sdk_missing',
      message:
        'The shipLua SDK is not in this place yet. Install it first; setup can add it for you.',
    });
  } else if (sdkState === 'outdated') {
    warnings.push({
      code: 'sdk_outdated',
      message: `This place has SDK ${sdk.version}; ${latest} is out. Update it first so every step is counted the same way.`,
    });
  } else if (sdkState === 'not_started') {
    warnings.push({
      code: 'sdk_not_started',
      message:
        'No server script starts the SDK (ShipLua.Init). Finish the SDK setup with your ingest key, or no step will be sent.',
    });
  }
  const others = [...tracked].filter((name) => !name.startsWith(`${JOURNEY_FUNNEL}:`));
  if (others.length > 0) {
    warnings.push({
      code: 'existing_funnel',
      message: `The place already sends funnel steps (${others.slice(0, 4).join(', ')}). Setup leaves them as they are and adds only the Journey steps that are missing.`,
    });
  }
  if (usesOtherAnalytics(scripts)) {
    warnings.push({
      code: 'other_analytics',
      message:
        'Another analytics tool (Roblox AnalyticsService or GameAnalytics) is in use. It keeps working; shipLua does not remove or copy its calls.',
    });
  }
  if (!purchase) {
    warnings.push({
      code: 'no_purchase_handler',
      message:
        'No ProcessReceipt or game pass handler was found. If the game sells something, place the purchase line by hand.',
    });
  } else if (receiptUntracked(scripts, purchase)) {
    warnings.push({
      code: 'purchase_untracked',
      message:
        'ProcessReceipt does not record purchases yet. Setup adds TrackDeveloperProduct so each receipt counts once by its PurchaseId.',
    });
  }
  if (!input.published) {
    warnings.push({
      code: 'unpublished',
      message:
        'This place is not published. Live events only come from a published game; playtests in Studio send test events.',
    });
  }
  if (input.signals.fileSync !== 'none') {
    warnings.push({
      code: 'file_synced',
      message:
        'This project syncs from files. Change the files, not Studio, or the next sync overwrites the edits.',
    });
  }

  return {
    funnelName: 'New player journey',
    steps,
    sdk: {
      state: sdkState,
      version: sdk.version,
      latest,
      modulePath: sdk.modulePath,
      requireExpression,
    },
    purchaseFix: purchaseEdits.fix,
    warnings,
    routes: setupRoutes(input.signals),
    scriptsRead: scripts.length,
  };
}

/** The edits for what a person approved, in order, each shared edit once. */
export function selectedEdits(
  plan: FunnelSetupPlanDto,
  choices: FunnelSetupChoice[],
  includePurchaseFix = true,
): ScriptEdit[] {
  const edits: ScriptEdit[] = [];
  const seen = new Set<string>();
  const add = (placement: StepPlacement | null | undefined) => {
    for (const edit of placement?.edits ?? []) {
      if (seen.has(edit.id)) continue;
      seen.add(edit.id);
      edits.push(edit);
    }
  };
  for (const step of plan.steps) {
    const choice = choices.find((candidate) => candidate.key === step.key);
    if (choice && !choice.enabled) continue;
    if (step.alreadyTracked) continue;
    const placement = choice?.placementId
      ? step.placements.find((candidate) => candidate.id === choice.placementId)
      : step.placements[0];
    add(placement);
  }
  if (includePurchaseFix) add(plan.purchaseFix);
  return edits;
}

/** The dashboard funnel for the approved steps, in journey order. */
export function setupFunnelDefinition(
  steps: { key: FunnelStepKey; label?: string | undefined }[],
): FunnelDefinition {
  const ordered = [...steps].sort(
    (a, b) => JOURNEY_STEPS[a.key].order - JOURNEY_STEPS[b.key].order,
  );
  return {
    steps: ordered.map((step) => ({
      category: 'funnel',
      name: eventName(step.key),
      label: (step.label ?? JOURNEY_STEPS[step.key].label).slice(0, 60),
    })),
    windowHours: JOURNEY_WINDOW_HOURS,
    ordered: true,
  };
}

/** Applies edits to script text the way the plugin and the CLI do; null when an anchor moved. */
export function applyEditToSource(source: string, edit: ScriptEdit): string | null {
  if (edit.op === 'create_script') return edit.text;
  if (edit.op === 'prepend') return `${edit.text}\n${source}`;
  const anchor = edit.anchor ?? '';
  if (countOccurrences(source, anchor) !== 1) return null;
  const at = source.indexOf(anchor);
  const lineEnd = source.indexOf('\n', at + anchor.length);
  if (lineEnd < 0) return `${source}\n${edit.text}`;
  return `${source.slice(0, lineEnd + 1)}${edit.text}\n${source.slice(lineEnd + 1)}`;
}

/** The full starter funnel, used to watch for first events whatever steps were kept. */
export function journeyDefinition(): FunnelDefinition {
  return setupFunnelDefinition(FUNNEL_STEP_KEYS.map((key) => ({ key })));
}

/** "Waiting for first events" until step 1 is seen; "live" once every step has players. */
export function funnelSetupStatus(result: FunnelResultDto): SetupFunnelStatusDto {
  const counts = result.groups[0]?.steps ?? [];
  const steps = FUNNEL_STEP_KEYS.map((key, index) => ({
    key,
    event: eventName(key),
    players: counts[index]?.users ?? 0,
  }));
  const seen = steps.filter((step) => step.players > 0).length;
  const state =
    (steps[0]?.players ?? 0) === 0 ? 'waiting' : seen === steps.length ? 'live' : 'partial';
  return {
    state,
    steps,
    message:
      state === 'waiting'
        ? 'Waiting for first events. Publish the place and join it once; steps show up within a minute.'
        : state === 'partial'
          ? 'The funnel is live. Later steps fill in as players reach them.'
          : 'Every step has been seen. The funnel is live on your dashboard.',
  };
}
