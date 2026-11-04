import { renderMarkdown, toolPicture } from './render.js';
import { makeAlerts } from './alerts.js';
import { doctorText, runDoctor, type DoctorDeps } from './doctor.js';
import { addHistory, fromInput, NEWLINE_MARK, readHistory, searchHistory } from './history.js';
import { pickChoice } from './menu.js';
import { errorAnswer, exitCodeFor, EXIT, scriptOutput, type ScriptOptions } from './script-mode.js';
import {
  agentResultLines,
  compareLines,
  gameMetrics,
  healthLine,
  impactLines,
  listGames,
  pickGame,
  recentRelease,
  within,
  type Game,
} from './game-data.js';
import {
  loadScriptIndex,
  mentionAt,
  mentionComplete,
  mentionLines,
  mentionNote,
  mentionsIn,
} from './mentions.js';
import { addNote, findNotes, notesPrompt, NOTES_FILE } from './project-notes.js';
import { restartSelf } from './restart.js';
import { SessionCost } from './session-cost.js';
import { CLEAR_SCREEN, LiveArea, OPEN_SCREEN, Transcript, type Entry } from './screen.js';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { createInterface, type Interface } from 'node:readline/promises';
import type { AiModeDto, CliAiStatusDto } from '@luaflow/contracts';
import {
  anthropicBackend,
  creditsBackend,
  ownBackend,
  remoteTools,
  runAgent,
  statusLine,
  Cancelled,
  type Backend,
  type Message,
} from './chat.js';
import type { CliConfig } from './config.js';
import { featureLines } from './features.js';
import type { LocalTool } from './mcp-stdio.js';
import { currentMargin, say, setMargin, setRecorder, setWrap, warn, withMargin } from './output.js';
import { RemoteError, type Remote } from './remote.js';
import { listSessions, loadSession, newSessionId, saveSession } from './sessions.js';
import {
  AGENT_ROLES,
  agentRole,
  AS_MESSAGE,
  completer,
  guidedPrompt,
  helpLines,
  menuLines,
  logText,
  playtestPrompt,
  playtestSeconds,
  resolveSlash,
  whyPrompt,
} from './slash.js';
import {
  checkpointLabel,
  NO_TERMINAL,
  UndoStack,
  type Checkpoint,
  type Decision,
  type Gate,
  type Part,
  type PartChoice,
  type Preview,
} from './staging.js';
import { editorCommand, editText } from './editor.js';
import { lineDiff } from './edits.js';
import { STUDIO_MCP_PREFIX } from './studio-mcp.js';
import { PLUGIN_TOOL_NAMES } from './studio-tools.js';
import {
  approvalHint,
  streamPreview,
  approvalQuestion,
  partHint,
  partQuestion,
  readPart,
  banner,
  bannerDetail,
  answerLines,
  belowPrompt,
  clearBelow,
  creditWarning,
  makePaint,
  modelName,
  previewLines,
  promptTop,
  readDecision,
  rule,
  SPINNER,
  statusBar,
  toolDetail,
  toolStart,
  toolEnd,
  usageParts,
  userLine,
  visible,
  wrapText,
  watchingText,
  type Paint,
  type ToolSource,
  type Watching,
} from './tui.js';
import { offerUpdate } from './update-prompt.js';
import { CLI_VERSION } from './version.js';
import { watching } from './watch.js';

/** `shiplua ai`, `shiplua ai use own|credits`: the same setting as the dashboard toggle. */
export async function aiCommand(remote: Remote, sub?: string, arg?: string): Promise<number> {
  if (sub === 'use') {
    if (arg !== 'own' && arg !== 'credits') {
      warn('Use: shiplua ai use own | shiplua ai use credits');
      return 1;
    }
    const status = await remote.setAiMode(arg);
    say(`AI mode: ${status.mode === 'own' ? 'your own key or AI CLI' : 'shipLua credits'}.`);
    return 0;
  }
  const status = await remote.aiStatus();
  say(`AI mode: ${status.mode} · plan ${status.plan.name}`);
  say(
    `Credits: ${status.credits.available} left, ${status.credits.spentThisPeriod} spent this month${status.credits.hardCap === null ? '' : ` (cap ${status.credits.hardCap})`}, resets ${status.credits.periodEnd.slice(0, 10)}`,
  );
  say(status.access.allowed ? 'shiplua chat: available' : `shiplua chat: ${status.access.reason}`);
  return 0;
}

/** What chat needs from the Studio bridge: its tools, and to let go of the port. */
export interface ChatBridge {
  tools(): Promise<LocalTool[]>;
  release(): Promise<void>;
  /** For /doctor: the plugin bridge and Roblox Studio MCP as they are now. */
  health?(): Pick<DoctorDeps, 'bridge' | 'studioMcp' | 'sdk'>;
}

/** Hands the terminal to the member's own AI CLI, with shipLua tools offered over MCP. */
async function runOwnCli(cli: string, bridge: ChatBridge): Promise<number> {
  await bridge.release();
  say(`[own AI CLI · ${cli} · tokens counted by ${cli} · no credits used]`);
  say(`Add shipLua's tools there once: ${cli} mcp add shiplua -- shiplua mcp`);
  return new Promise((resolve) => {
    const child = spawn(cli, [], { stdio: 'inherit' });
    child.on('error', (error) => {
      warn(`${cli} could not start: ${error.message}`);
      resolve(1);
    });
    child.on('exit', (code) => resolve(code ?? 0));
  });
}

/** What the agent's terminal looks like; tests pass a plain one. */
export interface ChatView {
  /** Prompt box, status bar and colours: only in a real terminal. */
  fancy: boolean;
  /** Colours too (off with NO_COLOR). */
  colour?: boolean;
  width: () => number;
  /** The running CLI file, for the update prompt. */
  self?: string;
  /** The newest CLI version known, for the update prompt. */
  latest?: string;
  /** The arguments this run started with, to start the new version the same way. */
  args?: string[];
  /** `shiplua -p "question"`: one answer for scripts (see script-mode.ts). */
  script?: ScriptOptions;
  /** `shiplua -c`: pick up the last conversation without asking. */
  continueLast?: boolean;
}

const plainView: ChatView = { fancy: false, width: () => 80 };

/** The last conversation is offered on start when it is this recent. */
const RESUME_WITHIN_MS = 12 * 60 * 60 * 1000;

/** "5 min ago", "3 h ago". */
export function timeAgo(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
}

/**
 * `shiplua chat [question]`: a terminal agent for the member's game. Runs on shipLua credits or
 * on their own key / AI CLI (shiplua ai use own|credits). In a terminal it shows a banner, a
 * prompt box with the mode and what shipLua watches under it, offers a new CLI version first,
 * and warns when credits run low. Ctrl+C stops a running reply; when idle it asks before
 * quitting. Out of credits, it offers to switch to the member's own key.
 */
export async function chatCommand(
  config: CliConfig,
  remote: Remote,
  bridge: ChatBridge,
  question: string | undefined,
  interactive = process.stdin.isTTY === true,
  view: ChatView = plainView,
): Promise<number> {
  const paint = makePaint(view.fancy && view.colour !== false);
  const status = await remote.aiStatus();
  const mentionIndex: MentionIndex = { paths: null, loadedAt: 0, loading: false };
  const rl = interactive
    ? createInterface({
        input: process.stdin,
        output: process.stdout,
        // Tab completes "@script" names, then "/" commands.
        completer: (line: string) =>
          mentionComplete(line, mentionIndex.paths ?? []) ?? completer(line),
        // ↑/↓ and Ctrl+R reach back into earlier sessions too.
        history: readHistory(config.home),
        historySize: 200,
        removeHistoryDuplicates: true,
      })
    : null;
  const cleanups: (() => void)[] = [];
  try {
    return await chatLoop({
      config,
      remote,
      bridge,
      question,
      rl,
      view,
      paint,
      status,
      cleanups,
      mentionIndex,
    });
  } finally {
    for (const cleanup of cleanups) cleanup();
    rl?.close();
    setRecorder(null);
    setWrap(null);
  }
}

/** The open place's script paths for "@", read when "@" is first typed and again after 2 min. */
interface MentionIndex {
  paths: string[] | null;
  loadedAt: number;
  loading: boolean;
}

async function chatLoop(input: {
  mentionIndex: MentionIndex;
  config: CliConfig;
  remote: Remote;
  bridge: ChatBridge;
  question: string | undefined;
  rl: Interface | null;
  view: ChatView;
  paint: Paint;
  status: CliAiStatusDto;
  /** Run when chat ends, however it ends. */
  cleanups: (() => void)[];
}): Promise<number> {
  const { config, remote, bridge, rl, view, paint, status } = input;
  // Ctrl+C: stops the running reply; when idle, ends the open question (a plain question
  // then counts as "no"; at the prompt shipLua asks before quitting).
  let running: AbortController | null = null;
  let waiting: AbortController | null = null;
  rl?.on('SIGINT', () => {
    if (running) running.abort();
    else if (waiting) waiting.abort();
  });
  // Everything printed above the prompt box, to repaint the screen after a resize.
  const transcript = new Transcript();
  // The prompt of an open question (not the prompt box), to draw it again after a repaint.
  let asking: string | null = null;
  const ask = async (prompt: string, signal?: AbortSignal, record = true): Promise<string> => {
    if (!rl) return '';
    asking = prompt;
    try {
      let answer: string;
      if (signal) {
        answer = await rl.question(prompt, { signal });
      } else {
        waiting = new AbortController();
        try {
          answer = await rl.question(prompt, { signal: waiting.signal });
        } catch {
          say('');
          return '';
        } finally {
          waiting = null;
        }
      }
      if (record) transcript.add(`${prompt}${answer}`);
      return answer;
    } finally {
      asking = null;
    }
  };
  const hostedModel = modelName(status.hostedModel);
  // Staff studios are not counted (no credits, no message limit); older servers don't say.
  const counted = status.messages?.counted !== false;
  if (view.fancy) {
    process.stdout.write(OPEN_SCREEN);
    // Two columns, so text never touches the window edge (some consoles have no padding).
    setMargin('  ');
    setRecorder((line) => transcript.add(line));
    setWrap(view.width);
  }
  // Set while the update menu is open: draws it again after a repaint.
  let menuFresh: (() => void) | null = null;
  // Draws the prompt box or the live area after a repaint; set once they exist.
  let screenTail: () => boolean = () => false;
  /** Writes the open question's prompt and what is typed so far, cursor where it was. */
  const writeLine = () => {
    if (!rl) return;
    const prompt = rl.getPrompt();
    process.stdout.write(`${prompt}${rl.line}`);
    if (rl.cursor >= rl.line.length) return;
    const columns = Math.max(1, process.stdout.columns || 80);
    const at = rl.getCursorPos();
    const up = Math.floor((visible(prompt) + rl.line.length) / columns) - at.rows;
    process.stdout.write(`${up > 0 ? `\x1b[${up}A` : ''}\x1b[${at.cols + 1}G`);
  };
  /**
   * After a resize: clear the screen and draw it all again at the new width. Terminals reflow
   * old lines (or don't) and move the cursor while they do, so redrawing the box from where the
   * cursor is left a second box behind (and cut off the left edge in full screen).
   */
  const repaint = () => {
    process.stdout.write(`${CLEAR_SCREEN}${transcript.render(view.width())}`);
    if (screenTail()) return;
    if (menuFresh) menuFresh();
    else if (asking !== null) writeLine();
  };
  let resizeTimer: NodeJS.Timeout | null = null;
  // Waits for the window to settle: dragging an edge sends many resize events.
  const onResize = () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeTimer = null;
      repaint();
    }, 80);
  };
  if (view.fancy && rl) {
    process.stdout.on('resize', onResize);
    input.cleanups.push(() => {
      process.stdout.off('resize', onResize);
      if (resizeTimer) clearTimeout(resizeTimer);
    });
  }
  if (view.fancy) {
    const detail = bannerDetail({
      mode: status.mode,
      model: status.mode === 'credits' ? hostedModel : modelName(config.model),
      plan: status.plan.name,
      creditsLeft: status.credits.available,
      counted,
    });
    for (const line of banner(
      { version: CLI_VERSION, detail, cwd: process.cwd(), home: homedir() },
      paint,
    )) {
      say(line);
    }
    if (rl && view.latest && view.self) {
      const updated = await offerUpdate({
        config,
        remote,
        latest: view.latest,
        self: view.self,
        choose: (choices) =>
          pickChoice({
            keys: process.stdin,
            out: process.stdout,
            choices,
            paint,
            width: view.width,
            margin: currentMargin(),
            record: (line) => transcript.add(line),
            register: (fresh) => {
              menuFresh = fresh;
            },
          }),
        say,
        paint,
        out: { write: (text) => process.stdout.write(text), isTTY: true },
        record: (line) => transcript.add(line),
        margin: currentMargin(),
      });
      if (updated === 'updated') {
        // Start the new version in this terminal, the same way this one started.
        say(paint.dim('Restarting on the new version…'));
        for (const cleanup of input.cleanups.splice(0)) cleanup();
        setRecorder(null);
        setWrap(null);
        rl.close();
        return restartSelf(view.self, view.args ?? []);
      }
    }
  }
  if (!status.access.allowed) {
    warn(status.access.reason ?? 'shiplua chat is not available on this plan.');
    return 1;
  }
  const pick = (mode: AiModeDto) =>
    mode === 'credits' ? { backend: creditsBackend(remote) } : ownBackend(config);
  const first = pick(status.mode);
  if ('cli' in first) {
    rl?.close();
    return runOwnCli(first.cli, bridge);
  }
  if ('error' in first) {
    warn(first.error);
    return 1;
  }
  let backend: Backend = first.backend;
  // Credits left at the start and spent before this session, to tell when they run low.
  const credits = { ...status.credits };
  let warnedCredits = false;
  const checkCredits = (available: number | null) => {
    if (backend.mode !== 'credits' || available === null || !counted) return;
    credits.spentThisPeriod += Math.max(0, credits.available - available);
    credits.available = available;
    if (warnedCredits) return;
    const text = creditWarning(credits);
    if (!text) return;
    warnedCredits = true;
    say(`${paint.warn('●')} ${text}`);
  };
  checkCredits(credits.available);
  const localTools = await bridge.tools();
  const tools = [...localTools];
  try {
    tools.push(...remoteTools(remote, await remote.listTools(), localTools));
  } catch {
    warn('Studio data tools are unavailable right now; SDK and funnel tools still work.');
  }
  let watch: Watching | null = null;
  if (view.fancy) {
    void watching(remote).then((value) => {
      watch = value;
    });
    say(
      paint.dim(
        `${tools.length} tools ready · / for commands · @ to name a script · Ctrl+C stops a reply`,
      ),
    );
  } else {
    say(
      view.script
        ? `shipLua · ${backend.label} · ${tools.length} tools`
        : `shipLua chat · ${backend.label} · ${tools.length} tools. Type /exit to leave.`,
    );
  }

  // The game this session works on, and its numbers against last week (no credits used).
  let games: Game[] = [];
  let game: Game | null = null;
  try {
    games = await within(listGames(remote), 4_000);
    game = pickGame(games, config.projectId);
  } catch {
    // Not signed in to a studio with games, or shipLua is slow: the line is left out.
  }
  if (view.fancy && game) {
    try {
      const data = await within(gameMetrics(remote, game), 4_000);
      const playing =
        games.length === 1 ? ((await watching(remote).catch(() => null))?.playing ?? null) : null;
      say(`${healthLine(data, playing, paint)} ${paint.dim('· /compare')}`);
    } catch {
      // No analytics yet, or slow: chat starts without the line.
    }
  }

  // SHIPLUA.md: the person's notes for this game, sent with each new conversation.
  let notes = findNotes(process.cwd());
  if (view.fancy) {
    say(
      notes
        ? paint.dim(
            `Using ${NOTES_FILE} (${notes.lines} lines${notes.truncated ? ', cut to 8,000 characters' : ''}) · /memory shows it\n`,
          )
        : paint.dim(`No ${NOTES_FILE} here · /memory add <note> starts one\n`),
    );
  }
  const alerts = makeAlerts(process.stdout, view.fancy);
  const cost = new SessionCost();
  let history = readHistory(config.home);

  const undo = new UndoStack();
  let planOnly = false;
  let sessionId = newSessionId();
  const modeText = () =>
    [
      backend.mode === 'credits' ? 'shipLua credits' : backend.label,
      backend.mode === 'credits' ? hostedModel : modelName(config.model),
      planOnly ? 'plan mode' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  const bottom = (width: number, menu: string[] = []) => [
    rule(width, paint),
    ...menu,
    statusBar(modeText(), watch, width, paint),
  ];
  // While shipLua works: a spinner line, the rule and the status bar stay at the bottom.
  const live = new LiveArea(process.stdout, () => bottom(view.width()), view.width);
  /**
   * Output while a reply runs goes above the live area. An entry drawn for the width (a reply)
   * is drawn again at the new width when the screen is repainted after a resize.
   */
  const out = (entry: Entry) => {
    if (!view.fancy) {
      say(typeof entry === 'string' ? entry : entry(view.width()));
      return;
    }
    const text = withMargin(typeof entry === 'string' ? entry : entry(view.width()));
    transcript.add(typeof entry === 'string' ? text : (width: number) => withMargin(entry(width)));
    const wrapped = wrapText(text, view.width());
    if (live.running) live.print(wrapped);
    else process.stdout.write(`${wrapped}\n`);
  };

  // Under the input line: the rule, the "/" menu while the line starts with "/", the status bar.
  let atPrompt = false;
  const loadMentions = () => {
    const index = input.mentionIndex;
    if (index.loading || (index.paths !== null && Date.now() - index.loadedAt < 120_000)) return;
    index.loading = true;
    void loadScriptIndex(tools)
      .then((paths) => {
        index.paths = paths;
      })
      .catch(() => {
        index.paths = [];
      })
      .finally(() => {
        index.loading = false;
        index.loadedAt = Date.now();
        if (atPrompt) drawBelow();
      });
  };
  const drawBelow = () => {
    if (!rl) return;
    const line = rl.line;
    const width = view.width();
    const menuOpen = line.startsWith('/') && !line.includes(' ');
    const mention = menuOpen || search ? null : mentionAt(line.slice(0, rl.cursor));
    if (mention !== null) loadMentions();
    const extra = search
      ? [
          `${currentMargin()}${paint.dim(
            search.matches.length === 0
              ? `history search "${search.query}": no match · Esc goes back`
              : `history search "${search.query}" ${search.index + 1}/${search.matches.length} · Ctrl+R older · Esc goes back`,
          )}`,
        ]
      : menuOpen
        ? menuLines(line, paint, width)
        : mention !== null
          ? mentionLines(input.mentionIndex.paths, mention, paint, currentMargin())
          : [];
    process.stdout.write(belowPrompt(bottom(width, extra), rl.getCursorPos().cols, width));
  };
  // The whole screen at the bottom (prompt box, live area) once they exist.
  screenTail = () => {
    if (atPrompt && rl) {
      process.stdout.write(promptTop(view.width(), paint));
      writeLine();
      drawBelow();
      return true;
    }
    if (live.running) {
      live.redrawFresh();
      return true;
    }
    return false;
  };
  // Ctrl+R at the prompt: steps back through earlier prompts that contain what was typed.
  let search: { query: string; matches: string[]; index: number; original: string } | null = null;
  const setLine = (text: string) => {
    if (!rl) return;
    rl.write(null, { ctrl: true, name: 'e' });
    rl.write(null, { ctrl: true, name: 'u' });
    if (text) rl.write(text);
  };
  // Pasted text keeps its line breaks (shown as ↵) instead of sending each line; so does a line
  // ending in "\" followed by Enter. Ctrl+R is handled here too. Everything else goes to readline.
  let pasting = false;
  const readlineKeys = process.stdin.listeners('keypress') as ((...args: unknown[]) => void)[];
  const keyFilter = (text: unknown, key: { name?: string; ctrl?: boolean } | undefined) => {
    const forward = () => {
      for (const listener of readlineKeys) listener(text, key);
    };
    const name = key?.name;
    if (name === 'paste-start' || name === 'paste-end') {
      pasting = name === 'paste-start';
      return;
    }
    if (!atPrompt || !rl) return forward();
    if (name === 'return' || name === 'enter') {
      if (pasting) {
        rl.write(` ${NEWLINE_MARK} `);
        return;
      }
      if (rl.line.endsWith('\\') && rl.cursor === rl.line.length) {
        rl.write(null, { name: 'backspace' });
        rl.write(` ${NEWLINE_MARK} `);
        return;
      }
    }
    if (key?.ctrl && name === 'r') {
      if (!search) {
        const query = rl.line;
        search = {
          query,
          matches: searchHistory(history, query).filter((item) => item !== query),
          index: 0,
          original: query,
        };
      } else if (search.matches.length > 0) {
        search.index = (search.index + 1) % search.matches.length;
      }
      const found = search.matches[search.index];
      if (found !== undefined) setLine(found);
      return;
    }
    if (search && name === 'escape') {
      const original = search.original;
      search = null;
      setLine(original);
      return;
    }
    search = null;
    return forward();
  };
  if (view.fancy && rl) {
    for (const listener of readlineKeys) process.stdin.off('keypress', listener);
    process.stdin.on('keypress', keyFilter);
    // Bracketed paste: the terminal marks pasted text so line breaks inside it don't send it.
    process.stdout.write('\x1b[?2004h');
    input.cleanups.push(() => {
      process.stdout.write('\x1b[?2004l');
      process.stdin.off('keypress', keyFilter);
      for (const listener of readlineKeys) process.stdin.on('keypress', listener);
    });
  }
  // Always redrawn: readline wipes what is under the line when it refreshes it (backspace).
  const onKey = () =>
    setImmediate(() => {
      if (atPrompt) drawBelow();
    });
  if (view.fancy && rl) process.stdin.on('keypress', onKey);

  const readQuestion = async (): Promise<string | null> => {
    const width = view.width();
    if (view.fancy) process.stdout.write(promptTop(width, paint));
    waiting = new AbortController();
    const prompt = view.fancy ? `${currentMargin()}${paint.dim('>')} ` : '› ';
    try {
      const pending = ask(prompt, waiting.signal, false);
      if (view.fancy) drawBelow();
      atPrompt = true;
      const typed = await pending;
      search = null;
      if (typed.trim()) history = addHistory(config.home, history, typed);
      const text = typed;
      if (view.fancy) {
        // The box goes; the message stays as a grey block, with a blank line before the reply.
        // Measured at the width now: the window may have changed while the person typed.
        const columns = Math.max(1, process.stdout.columns || width + 1);
        const rows = Math.max(1, Math.ceil((visible(prompt) + visible(text)) / columns));
        process.stdout.write(`\x1b[${rows + 1}A${clearBelow}`);
        if (text.trim()) {
          const sent = text.trim();
          process.stdout.write(`${userLine(sent, view.width(), paint)}\n\n`);
          transcript.add((w) => userLine(sent, w, paint));
          transcript.add('');
        }
      }
      return fromInput(text);
    } catch {
      if (view.fancy) process.stdout.write(`\r${clearBelow}`);
      return null;
    } finally {
      atPrompt = false;
      waiting = null;
    }
  };

  // Live tool calls: a spinner while one runs, then ✓ or ✗ with a short result.
  const sourceOf = (name: string): ToolSource =>
    name.startsWith(STUDIO_MCP_PREFIX)
      ? 'Studio'
      : PLUGIN_TOOL_NAMES.has(name)
        ? 'Plugin'
        : 'shipLua';
  // One spinner for the whole reply: "Working…" until a tool runs, then the tool's own line.
  let spin: { label: [ToolSource, string, string] } | null = null;
  let ticker: NodeJS.Timeout | null = null;
  let frame = 0;
  let startedAt = Date.now();
  // Credits this reply has used so far, from each model turn (shown while it works).
  let replyCredits = 0;
  const spinLine = () => {
    const mark = paint.accent(SPINNER[frame++ % SPINNER.length] ?? '·');
    const secs = Math.floor((Date.now() - startedAt) / 1000);
    const spent = replyCredits > 0 && counted ? ` · ${replyCredits} credits so far` : '';
    if (!spin) {
      return withMargin(
        `${mark} ${paint.warn('Working…')} ${paint.dim(`(${secs}s${spent} · Ctrl+C stops)`)}`,
      );
    }
    const [source, name, detail] = spin.label;
    return withMargin(toolStart(source, name, detail, paint, mark));
  };
  const startWorking = () => {
    if (!view.fancy) return;
    alerts.set('working');
    startedAt = Date.now();
    live.start();
    live.setSpinner(spinLine());
    ticker = setInterval(() => live.setSpinner(spinLine()), 100);
  };
  const stopWorking = () => {
    if (ticker) clearInterval(ticker);
    ticker = null;
    spin = null;
    live.stop();
  };
  const endSpin = (mark: string, extra = '') => {
    if (!spin) return;
    const [source, name, detail] = spin.label;
    spin = null;
    live.print(
      withMargin(`${toolStart(source, name, detail, paint, mark)}${extra ? `\n${extra}` : ''}\n`),
    );
    live.setSpinner(spinLine());
  };
  const onTool = (name: string, input: Record<string, unknown>) => {
    const source = sourceOf(name);
    const detail = toolDetail(input);
    if (!view.fancy) {
      say(`  · ${name}${detail ? ` ${detail}` : ''}`);
      return;
    }
    spin = { label: [source, name, detail] };
    live.setSpinner(spinLine());
  };
  const onResult = (_name: string, ok: boolean, text: string) => {
    if (spin) {
      endSpin(ok ? paint.ok('●') : paint.danger('●'), toolEnd(ok, text, paint) ?? '');
      return;
    }
    const line = view.fancy ? toolEnd(ok, text, paint) : ok ? null : `    ✗ ${text.slice(0, 200)}`;
    if (line) out(line);
  };
  const askLine = async (question: string, signal?: AbortSignal): Promise<string> => {
    if (!rl) return '';
    asking = question;
    let answer: string;
    try {
      answer = await rl.question(question, signal ? { signal } : {});
    } finally {
      asking = null;
    }
    transcript.add(`${question}${answer}`);
    return answer;
  };
  // "e": the person's editor opens the new text; readline lets go of the terminal meanwhile.
  const editPart = (part: Part, name: string): string | undefined => {
    if (!rl) return undefined;
    rl.pause();
    const raw = process.stdin.isTTY ? process.stdin.isRaw : false;
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    let saved: string | null;
    try {
      saved = editText(part.text, `${name.split('.').at(-1) ?? 'change'}.luau`);
    } finally {
      if (process.stdin.isTTY) process.stdin.setRawMode(raw);
      rl.resume();
    }
    if (saved === null) {
      warn(
        `The editor did not start (${editorCommand().join(' ')}). Set EDITOR to the one you use.`,
      );
      return undefined;
    }
    if (saved !== part.text) {
      for (const line of previewLines({ ...partPreview(part, saved), target: name }, paint)) {
        say(line);
      }
    }
    return saved;
  };
  const partPreview = (part: Part, text: string) => ({
    title: 'Your version',
    target: '',
    source: '',
    diff: lineDiff(part.text, text).split('\n'),
    raw: [],
    note: null,
  });
  const reviewParts = async (
    preview: Preview,
    parts: Part[],
    signal?: AbortSignal,
  ): Promise<PartChoice[]> => {
    const choices: PartChoice[] = [];
    let rest: 'keep' | 'drop' | null = null;
    for (const [index, part] of parts.entries()) {
      if (rest) {
        choices.push({ keep: rest === 'keep' });
        continue;
      }
      say(
        `${paint.accent('●')} ${paint.strong(`Edit ${index + 1} of ${parts.length}`)} ${paint.dim(preview.target)}`,
      );
      for (const line of previewLines(
        { ...preview, title: '', target: '', diff: part.diff, raw: [], note: null },
        paint,
      ).slice(1)) {
        say(line);
      }
      if (index === 0) say(`  ${partHint(paint)}`);
      const answer = readPart(await askLine(partQuestion(index, parts.length, paint), signal));
      if (answer === 'keep-rest' || answer === 'drop-rest') {
        rest = answer === 'keep-rest' ? 'keep' : 'drop';
        choices.push({ keep: rest === 'keep' });
      } else if (answer === 'edit') {
        const text = editPart(part, preview.target);
        choices.push(text === undefined ? { keep: false } : { keep: true, text });
      } else {
        choices.push({ keep: answer === 'keep' });
      }
    }
    return choices;
  };
  const gate: Gate = async (preview, signal) => {
    // The diff header names the change, so the spinner line goes while the person decides.
    const wasWorking = ticker !== null;
    stopWorking();
    for (const line of previewLines(preview, paint)) say(line);
    if (!rl) return 'skip';
    const parts = preview.parts ?? [];
    say(`  ${approvalHint(paint, preview.undoable !== false, parts.length)}`);
    const question = approvalQuestion(preview.source, paint);
    if (view.fancy) alerts.set('waiting');
    const answer = readDecision(await askLine(question, signal), parts.length);
    let decision: Decision;
    if (answer === 'review') decision = { parts: await reviewParts(preview, parts, signal) };
    else if (answer === 'edit') {
      // One edit opens at once; several are walked one at a time with "e" on each.
      const only = parts.length === 1 ? parts[0] : undefined;
      if (only) {
        const text = editPart(only, preview.target);
        decision = text === undefined ? 'skip' : { parts: [{ keep: true, text }] };
        if (text !== undefined && text !== only.text) {
          const ok = readDecision(
            await askLine(
              `  ${paint.strong('Apply your version?')} ${paint.accent('[a]')} apply  ${paint.dim('[s] skip')} `,
              signal,
            ),
          );
          if (ok !== 'apply') decision = 'skip';
        }
      } else decision = { parts: await reviewParts(preview, parts, signal) };
    } else decision = answer;
    const kept = typeof decision === 'string' ? null : decision.parts.filter((p) => p.keep).length;
    say(
      decision === 'apply' || (kept !== null && kept > 0)
        ? `  ${paint.ok('✓')} applying${kept !== null && parts.length > 1 ? ` ${kept} of ${parts.length} edits` : ''}`
        : `  ${paint.dim('skipped, nothing changed')}`,
    );
    if (wasWorking) startWorking();
    return kept === 0 ? 'skip' : decision;
  };

  const messages: Message[] = [];
  // `shiplua -p`: the answer is collected and written once, alone on stdout.
  const script = view.script
    ? { options: view.script, answer: [] as string[], tools: [] as string[], notApplied: 0 }
    : null;
  // One per message sent: where the conversation and the undo list stood before it.
  const checkpoints: Checkpoint[] = [];
  const menu = (choices: { label: string; detail?: string }[]) =>
    pickChoice({
      keys: process.stdin,
      out: process.stdout,
      choices,
      paint,
      width: view.width,
      margin: currentMargin(),
      record: (line) => transcript.add(line),
      register: (fresh) => {
        menuFresh = fresh;
      },
    });
  // The plugin's Run test, timed here (a model can't wait); null hands the test to the model.
  const runPlaytest = async (seconds: number): Promise<string | null> => {
    const control = tools.find((tool) => tool.name === 'playtest');
    const log = tools.find((tool) => tool.name === 'get_output_log');
    if (!control || !log) return null;
    try {
      const started = (await control.run({ action: 'run' })) as { ok?: unknown; message?: unknown };
      if (started?.ok === false) {
        warn(
          `Studio did not start the test${typeof started.message === 'string' ? `: ${started.message}` : '.'}`,
        );
        return null;
      }
    } catch {
      return null;
    }
    say(
      `${paint.accent('●')} Running a test in Studio for ${seconds}s ${paint.dim('· Ctrl+C stops it early')}`,
    );
    const stop = new AbortController();
    running = stop;
    await new Promise<void>((done) => {
      const timer = setTimeout(done, seconds * 1000);
      stop.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        done();
      });
    });
    running = null;
    const text = await log
      .run({ limit: 300 })
      .then(logText)
      .catch(() => '');
    await control.run({ action: 'stop' }).catch(() => undefined);
    say(
      `${paint.ok('✓')} Test stopped · ${text.split('\n').filter((line) => /^(error|warning):/.test(line)).length} errors and warnings`,
    );
    return text;
  };
  const addAgent = async (arg: string) => {
    if (!game) {
      say('No game in this studio yet. Add one in shipLua first.');
      return;
    }
    let role = agentRole(arg);
    if (!role) {
      if (!rl) {
        for (const option of AGENT_ROLES)
          say(`  ${option.id.padEnd(16)} ${paint.dim(option.role)}`);
        say(paint.dim('  /agent <role> adds one.'));
        return;
      }
      say(
        `${paint.accent('●')} Which Agent for ${game.name}? ${paint.dim('It runs by itself daily, only reads, and posts to the game board.')}`,
      );
      const picked = await menu(
        AGENT_ROLES.map((option) => ({ label: option.name, detail: option.role })),
      );
      if (picked === null) return;
      role = AGENT_ROLES[picked] ?? null;
      if (!role) return;
    }
    const reason = rl
      ? (
          await ask(
            `  ${paint.strong('What should it watch for?')} ${paint.dim('(Enter for the usual)')} `,
          )
        ).trim()
      : '';
    const result = await remote.callTool('create_agent', {
      starterRole: role.id,
      projectId: game.id,
      why: (reason || `${role.name} for ${game.name}, added from shiplua chat`).slice(0, 300),
    });
    for (const line of agentResultLines(result, role.name, config.site, paint)) say(line);
  };
  const rewind = async (arg: string) => {
    if (checkpoints.length === 0) {
      say(paint.dim('Nothing to rewind yet: send a message first.'));
      return;
    }
    const recent = checkpoints.slice(-8).reverse();
    let index = Number.parseInt(arg, 10) - 1;
    if (!(index >= 0 && index < recent.length)) {
      if (!rl) {
        for (const [n, point] of recent.entries()) say(`  ${n + 1}. ${checkpointLabel(point)}`);
        say(paint.dim('  /rewind <number> goes back to before that message.'));
        return;
      }
      say(`${paint.accent('●')} Go back to before which message?`);
      const picked = await menu(
        recent.map((point) => ({
          label: checkpointLabel(point),
          detail: timeAgo(Date.now() - point.at),
        })),
      );
      if (picked === null) return;
      index = picked;
    }
    const point = recent[index];
    if (!point) return;
    const changes = Math.max(0, undo.size - point.undoSize);
    let what = changes > 0 ? 0 : 2;
    if (changes > 0 && rl) {
      say(
        `${paint.accent('●')} ${changes} ${changes === 1 ? 'change' : 'changes'} in Studio since then.`,
      );
      const picked = await menu([
        { label: 'Undo the changes and the conversation' },
        { label: 'Undo only the changes in Studio' },
        { label: 'Go back in the conversation only' },
      ]);
      if (picked === null) return;
      what = picked;
    }
    if (what !== 2) {
      const done = await undo.rewindTo(point.undoSize);
      for (const label of done.undone) say(`${paint.ok('✓')} ${label}`);
      for (const note of done.studioOnly) say(`${paint.warn('●')} ${note}`);
      if (done.failed) {
        warn(`Stopped: ${done.failed}. The conversation is unchanged.`);
        return;
      }
    }
    if (what !== 1) {
      messages.length = point.messages;
      checkpoints.splice(checkpoints.indexOf(point));
      if (rl) saveSession(config.home, sessionId, messages);
      say(
        `${paint.ok('✓')} Back to before "${checkpointLabel(point)}". ${paint.dim('↑ brings that message back to edit.')}`,
      );
    }
  };
  const slash = async (input: string): Promise<'exit' | 'done' | null> => {
    const found = resolveSlash(input);
    if (!found) return null;
    if (found.kind === 'unknown') {
      warn(`There is no ${found.typed} command. /help lists them.`);
      return 'done';
    }
    if (found.kind === 'ambiguous') {
      warn(`Did you mean ${found.options.join(', ')}?`);
      return 'done';
    }
    const { name, arg } = found;
    try {
      switch (name) {
        case '/exit':
          return 'exit';
        case '/help':
          for (const line of helpLines(paint)) say(line);
          break;
        case '/plan':
          planOnly = arg === 'on' ? true : arg === 'off' ? false : !planOnly;
          say(
            planOnly
              ? `${paint.accent('●')} Plan mode on: shipLua plans and reads, nothing changes. /plan again to build.`
              : `${paint.accent('●')} Plan mode off: changes show as diffs to apply or skip.`,
          );
          break;
        case '/undo': {
          if (undo.size === 0) {
            say(paint.dim('Nothing to undo from this session. In Studio, Ctrl+Z still works.'));
            break;
          }
          const done = await undo.undo();
          if (done) {
            const failed =
              typeof done.result === 'string' &&
              /\b(failed|not found|no match)\b/i.test(done.result);
            say(
              failed
                ? `${paint.danger('✗')} ${done.label}: ${done.result as string}`
                : `${paint.ok('✓')} ${done.label}`,
            );
          }
          break;
        }
        case '/credits': {
          const now = await remote.aiStatus();
          if (now.messages?.counted === false) {
            say(
              `Staff · not counted: AI use in this studio uses no credits and has no message limit. ${paint.dim(`${now.plan.name} plan`)}`,
            );
            break;
          }
          say(
            `${now.credits.available.toLocaleString('en-US')} credits left · ${now.credits.spentThisPeriod.toLocaleString('en-US')} used this month${now.credits.hardCap === null ? '' : ` · cap ${now.credits.hardCap.toLocaleString('en-US')}`} · resets ${now.credits.periodEnd.slice(0, 10)} · ${now.plan.name} plan`,
          );
          const text = creditWarning(now.credits);
          if (text) say(`${paint.warn('●')} ${text}`);
          break;
        }
        case '/features': {
          const list = await remote.features();
          for (const line of featureLines(list, config.site, null, paint)) say(line);
          break;
        }
        case '/watch':
          watch = await watching(remote);
          say(
            watchingText(watch) || paint.dim('shipLua could not read what it watches right now.'),
          );
          break;
        case '/games': {
          const studio = await remote.callTool('get_studio', {});
          const games = Array.isArray(studio.experiences)
            ? (studio.experiences as { id: string; name: string }[])
            : [];
          const pick = Number(arg);
          if (arg && Number.isInteger(pick) && games[pick - 1]) {
            config.projectId = games[pick - 1]!.id;
            game = pickGame(await listGames(remote).catch(() => []), config.projectId);
            say(`${paint.ok('✓')} Working on ${games[pick - 1]!.name}.`);
            messages.push(
              {
                role: 'user',
                content: [
                  {
                    type: 'text',
                    text: `From now on, work on the game "${games[pick - 1]!.name}" (id ${games[pick - 1]!.id}).`,
                  },
                ],
              },
              { role: 'assistant', content: [{ type: 'text', text: 'OK.' }] },
            );
            break;
          }
          if (games.length === 0) say('No games in this studio yet. Add one in shipLua first.');
          games.forEach((game, index) =>
            say(
              `  ${paint.accent(String(index + 1))} ${game.name}${game.id === config.projectId ? paint.dim(' · current') : ''}`,
            ),
          );
          if (games.length > 1) say(paint.dim('  /games <number> picks one.'));
          break;
        }
        case '/model': {
          if (backend.mode === 'credits') {
            say(
              `${hostedModel || 'No hosted model'} on shipLua credits. Your plan decides which models you get; change it in the dashboard under Settings › AI, or use your own key (shiplua ai use own).`,
            );
            break;
          }
          const alias: Record<string, string> = {
            haiku: 'claude-haiku-5-5',
            sonnet: 'claude-sonnet-5-5',
            opus: 'claude-opus-5-5',
          };
          const wanted = alias[arg.toLowerCase()] ?? arg;
          if (!arg) {
            say(`${modelName(config.model)} on your key. /model haiku, sonnet or opus switches.`);
          } else if (!/^[a-z0-9.-]{3,64}$/.test(wanted) || !config.anthropicKey) {
            warn(
              config.anthropicKey
                ? `${arg} is not a model name.`
                : 'Your AI CLI picks its own model.',
            );
          } else {
            config.model = wanted;
            backend = anthropicBackend(config.anthropicKey, wanted);
            say(`${paint.ok('✓')} ${modelName(wanted)} answers from now on.`);
          }
          break;
        }
        case '/resume': {
          const past = listSessions(config.home);
          const pick = Number(arg);
          const chosen = arg && Number.isInteger(pick) ? past[pick - 1] : undefined;
          if (chosen) {
            const loaded = loadSession(config.home, chosen.id);
            if (!loaded) {
              warn('That session could not be read.');
              break;
            }
            messages.length = 0;
            messages.push(...loaded.messages);
            sessionId = loaded.id;
            say(`${paint.ok('✓')} Resumed "${loaded.title}" (${loaded.turns} questions).`);
            break;
          }
          if (past.length === 0) say(paint.dim('No past sessions on this computer yet.'));
          past.forEach((item, index) =>
            say(
              `  ${paint.accent(String(index + 1))} ${item.title} ${paint.dim(`· ${item.updatedAt.slice(0, 16).replace('T', ' ')}`)}`,
            ),
          );
          if (past.length > 0) say(paint.dim('  /resume <number> picks one.'));
          break;
        }
        case '/compare': {
          if (!game) {
            say('No game in this studio yet. Add one in shipLua first.');
            break;
          }
          const data = await gameMetrics(remote, game);
          for (const line of compareLines(data, paint, view.width())) say(line);
          const release = recentRelease(await remote.callTool('list_releases', {}), game.id);
          if (release) {
            const impact = await remote.callTool('get_release_impact', { releaseId: release.id });
            say('');
            for (const line of impactLines(impact, paint)) say(line);
          }
          say(paint.dim('  /why <question> digs into a move, with the numbers.'));
          break;
        }
        case '/agent': {
          await addAgent(arg);
          break;
        }
        case '/rewind': {
          await rewind(arg);
          break;
        }
        case '/clear':
          checkpoints.length = 0;
          messages.length = 0;
          sessionId = newSessionId();
          say(paint.dim('New conversation.'));
          break;
        case '/cost':
          for (const line of cost.lines()) say(line);
          break;
        case '/doctor': {
          const health = bridge.health?.();
          const lines = await runDoctor({
            signedIn: async () => {
              const now = await remote.aiStatus();
              return {
                plan: now.plan.name,
                allowed: now.access.allowed,
                reason: now.access.reason,
              };
            },
            latest: async () => (await remote.versions()).cli.version,
            bridge: health?.bridge ?? (() => null),
            studioMcp: health?.studioMcp ?? (() => null),
            sdk: health?.sdk ?? (() => ({ found: false, detail: 'not checked' })),
          });
          for (const line of doctorText(lines, paint)) say(line);
          break;
        }
        case '/memory': {
          const [verb, ...rest] = arg.split(/\s+/);
          const text = rest.join(' ').trim();
          if (verb === 'add' && text) {
            const path = addNote(process.cwd(), text, notes);
            notes = findNotes(process.cwd());
            // Applies now too, not only from the next conversation.
            messages.push(
              {
                role: 'user',
                content: [{ type: 'text', text: `New note for this game: ${text}` }],
              },
              { role: 'assistant', content: [{ type: 'text', text: 'Noted.' }] },
            );
            say(`${paint.ok('✓')} Added to ${path}`);
            break;
          }
          if (!notes) {
            say(`No ${NOTES_FILE} in this folder or above it.`);
            say(
              paint.dim(
                `  /memory add <note> starts one, e.g. /memory add never rename DataStore keys`,
              ),
            );
            break;
          }
          say(`${paint.strong(notes.path)} ${paint.dim(`· ${notes.lines} lines`)}`);
          for (const line of notes.text.split('\n').slice(0, 30)) say(`  ${paint.dim(line)}`);
          if (notes.lines > 30) say(paint.dim(`  … ${notes.lines - 30} more lines`));
          break;
        }
        case '/alerts':
          alerts.enabled = arg === 'on' ? true : arg === 'off' ? false : !alerts.enabled;
          say(
            alerts.enabled
              ? `${paint.ok('●')} Alerts on: a bell when a long reply ends or a change waits for you.`
              : `${paint.dim('●')} Alerts off. The window title still says what shipLua is doing.`,
          );
          break;
      }
    } catch (error) {
      warn(error instanceof Error ? error.message : String(error));
    }
    return 'done';
  };

  // Pick up where the person left off: asked when the last conversation is recent, or at once
  // with `shiplua -c`.
  if (rl && view.fancy && !input.question) {
    const last = listSessions(config.home, 1)[0];
    const age = last ? Date.now() - Date.parse(last.updatedAt) : Infinity;
    let resume = view.continueLast === true && last !== undefined;
    if (view.continueLast && !last) say(paint.dim('No earlier conversation on this computer.'));
    if (!resume && last && age < RESUME_WITHIN_MS) {
      say(
        `${paint.accent('●')} Last time: "${last.title}" ${paint.dim(`· ${timeAgo(age)} · ${last.turns} ${last.turns === 1 ? 'question' : 'questions'}`)}`,
      );
      const picked = await pickChoice({
        keys: process.stdin,
        out: process.stdout,
        choices: [{ label: 'Continue it' }, { label: 'Start a new conversation' }],
        paint,
        width: view.width,
        margin: currentMargin(),
        record: (line) => transcript.add(line),
        register: (fresh) => {
          menuFresh = fresh;
        },
      });
      resume = picked === 0;
      say('');
    }
    const loaded = resume && last ? loadSession(config.home, last.id) : null;
    if (loaded) {
      messages.push(...loaded.messages);
      sessionId = loaded.id;
      say(`${paint.ok('✓')} Continuing "${loaded.title}" (${loaded.turns} questions).\n`);
    }
  }

  let next = input.question;
  try {
    for (;;) {
      if (!next) {
        if (!rl) return 0;
        const text = await readQuestion();
        if (text === null) {
          // Ctrl+C at the prompt: ask first, a second Ctrl+C quits.
          waiting = new AbortController();
          let answer: string;
          try {
            answer = await ask(`${paint.warn('^C')} Quit shipLua? (y/N) `, waiting.signal);
          } catch {
            answer = 'y';
            say('');
          } finally {
            waiting = null;
          }
          if (/^y(es)?$/i.test(answer.trim())) break;
          continue;
        }
        next = text.trim();
        if (!next) continue;
      }
      const typed = next;
      const why = resolveSlash(next);
      if (why?.kind === 'command' && why.name === '/playtest') {
        next = playtestPrompt(
          playtestSeconds(why.arg),
          await runPlaytest(playtestSeconds(why.arg)),
          game,
        );
      }
      if (why?.kind === 'command' && ['/setup', '/experiment', '/config'].includes(why.name)) {
        next = guidedPrompt(why.name, why.arg, game) ?? next;
      }
      if (why?.kind === 'command' && why.name === '/why') {
        const asked = whyPrompt(why.arg);
        if (!asked) {
          warn('Ask your question after it, for example: /why players don’t come back');
          next = undefined;
          if (!rl) break;
          continue;
        }
        next = asked;
      }
      // /why and /playtest became a message for the model; every other "/" runs here.
      const asMessage = why?.kind === 'command' && AS_MESSAGE.has(why.name);
      const command = asMessage ? null : await slash(next);
      if (command === 'exit') break;
      if (command === 'done') {
        next = undefined;
        if (!rl) break;
        continue;
      }
      // A question given on the command line was never typed at the prompt: show it once.
      if (view.fancy && typed === input.question) say(`${paint.dim('>')} ${typed}`);
      // Where this run started: a failed run rolls back to here, so a half-finished tool
      // exchange (tool_use without its results) never reaches the next turn.
      const boundary = messages.length;
      checkpoints.push({ label: typed, undoSize: undo.size, messages: boundary, at: Date.now() });
      // A new conversation starts with the person's SHIPLUA.md notes.
      const firstOfConversation = messages.length === 0;
      messages.push({
        role: 'user',
        content: [
          ...(firstOfConversation && notes
            ? [{ type: 'text' as const, text: notesPrompt(notes) }]
            : []),
          { type: 'text', text: next },
          ...(mentionsIn(next).length > 0
            ? [{ type: 'text' as const, text: mentionNote(mentionsIn(next)) }]
            : []),
        ],
      });
      next = undefined;
      running = new AbortController();
      const signal = running.signal;
      try {
        // Margin and the answer's own indent come off the width, so no line wraps.
        const room = (width: number) => width - currentMargin().length - 2;
        // The answer as it streams: the last lines show above the spinner, then the finished
        // text replaces them, rendered as Markdown.
        let streamed = '';
        let paintedAt = 0;
        const onDelta = view.fancy
          ? (piece: string) => {
              streamed += piece;
              const now = Date.now();
              if (now - paintedAt < 60) return;
              paintedAt = now;
              live.setPreview(streamPreview(streamed, room(view.width()), paint));
            }
          : undefined;
        const onText = (text: string) => {
          if (script) {
            script.answer.push(text);
            return;
          }
          streamed = '';
          if (view.fancy) live.setPreview([]);
          return view.fancy
            ? out(
                (width) =>
                  `${answerLines(renderMarkdown(text.trim(), room(width), paint), paint).join('\n')}\n`,
              )
            : say(text);
        };
        const onValue = (name: string, value: unknown) => {
          if (!view.fancy) return;
          if (toolPicture(name, value, room(view.width()), paint).length === 0) return;
          out(
            (width) =>
              `${toolPicture(name, value, room(width), paint)
                .map((line) => `  ${line}`)
                .join('\n')}\n`,
          );
        };
        const replyStartedAt = Date.now();
        const creditsBefore = credits.available;
        replyCredits = 0;
        startWorking();
        const toolHook = script
          ? (name: string, args: Record<string, unknown>) => {
              script.tools.push(name);
              onTool(name, args);
            }
          : onTool;
        const resultHook = script
          ? (name: string, ok: boolean, text: string) => {
              if (NO_TERMINAL.startsWith(text) && text.length > 20) script.notApplied += 1;
              onResult(name, ok, text);
            }
          : onResult;
        const run = await runAgent(backend, tools, messages, onText, toolHook, signal, {
          ...(rl ? { gate } : {}),
          undo,
          planOnly,
          onResult: resultHook,
          onValue,
          ...(onDelta ? { onDelta } : {}),
          onTurn: (turn) => {
            if (turn.creditsLeft !== null) {
              replyCredits = Math.max(0, creditsBefore - turn.creditsLeft);
            }
          },
        });
        stopWorking();
        const tookMs = Date.now() - replyStartedAt;
        const used = run.creditsLeft === null ? null : Math.max(0, creditsBefore - run.creditsLeft);
        cost.add({ tokens: run.tokens, creditsUsed: used, ms: tookMs, counted: run.counted });
        if (script) {
          process.stdout.write(
            scriptOutput(
              {
                ok: true,
                answer: script.answer.join('\n\n'),
                model: run.model,
                tokens: run.tokens,
                creditsUsed: used,
                creditsLeft: run.creditsLeft,
                toolsUsed: [...new Set(script.tools)],
                changesNotApplied: script.notApplied,
                error: null,
              },
              script.options,
            ),
          );
          return EXIT.ok;
        }
        if (view.fancy) alerts.set('done', tookMs);
        if (view.fancy) {
          const took = Math.max(1, Math.round(tookMs / 1000));
          const doneAt = new Date().toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
          });
          say(
            paint.dim(
              [
                `✻ Worked for ${took}s`,
                `done ${doneAt}`,
                run.tierLabel ?? modelName(run.model),
                ...(backend.mode === 'credits'
                  ? usageParts({
                      counted: run.counted,
                      creditsUsed: used,
                      creditsLeft: run.creditsLeft,
                      messagesLeft: run.messagesLeft,
                    })
                  : []),
                undo.peek() && !undo.peek()?.studioOnly ? '/undo reverts the last change' : '',
              ]
                .filter(Boolean)
                .join(' · '),
            ),
          );
        } else {
          say(
            statusLine({
              label: backend.label,
              model: run.tierLabel ?? run.model,
              tokens: run.tokens,
              creditsLeft: run.creditsLeft,
              messagesLeft: run.messagesLeft,
              counted: run.counted,
            }),
          );
        }
        checkCredits(run.creditsLeft);
        if (rl) saveSession(config.home, sessionId, messages);
        if (view.fancy) say('');
      } catch (error) {
        endSpin(paint.danger('✗'));
        stopWorking();
        messages.length = boundary;
        // Nothing of this message stayed, unless a change landed before it failed.
        if (checkpoints.at(-1)?.messages === boundary && undo.size === checkpoints.at(-1)?.undoSize)
          checkpoints.pop();
        if (script) {
          const cancelled = signal.aborted || error instanceof Cancelled;
          if (script.options.json) {
            process.stdout.write(
              scriptOutput(
                {
                  ok: false,
                  answer: script.answer.join('\n\n'),
                  model: null,
                  tokens: 0,
                  creditsUsed: null,
                  creditsLeft: null,
                  toolsUsed: [...new Set(script.tools)],
                  changesNotApplied: script.notApplied,
                  error: cancelled
                    ? { code: 'cancelled', message: 'Cancelled.' }
                    : errorAnswer(error),
                },
                script.options,
              ),
            );
          } else if (!cancelled) {
            warn(error instanceof Error ? error.message : String(error));
          }
          return cancelled ? EXIT.cancelled : exitCodeFor(error);
        }
        if (signal.aborted || error instanceof Cancelled) {
          say(
            `${paint.danger('^C')} Cancelled, nothing more runs. ${paint.dim('Nothing waiting for your OK was applied.')}`,
          );
          if (!rl) return 130;
          continue;
        }
        const outOfCredits =
          error instanceof RemoteError &&
          error.code === 'plan_limit_reached' &&
          backend.mode === 'credits';
        warn(error instanceof Error ? error.message : String(error));
        if (!outOfCredits) {
          if (!rl) return 1;
          continue;
        }
        running = null;
        const answer = rl
          ? (await ask('Out of shipLua credits. Switch to your own key? [y/N] ')).trim()
          : '';
        if (!/^y(es)?$/i.test(answer)) {
          say('Your own key works any time: shiplua ai use own');
          if (!rl) return 1;
          continue;
        }
        await remote.setAiMode('own');
        const own = pick('own');
        if (!('backend' in own)) {
          rl?.close();
          if ('cli' in own) return runOwnCli(own.cli, bridge);
          warn(own.error);
          return 1;
        }
        backend = own.backend;
        say('Switched to your own key. Ask again.');
      } finally {
        running = null;
      }
      if (!rl) break;
    }
  } finally {
    process.stdin.off('keypress', onKey);
    setRecorder(null);
    setWrap(null);
  }
  return 0;
}
