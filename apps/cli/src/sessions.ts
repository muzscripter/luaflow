import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Message } from './chat.js';

/**
 * Past shiplua chat conversations for /resume, kept only on this computer in
 * ~/.shiplua/sessions (owner-only files). The newest 20 are kept.
 */

const KEEP = 20;

export interface SessionSummary {
  id: string;
  title: string;
  updatedAt: string;
  turns: number;
}

interface SessionFile extends SessionSummary {
  messages: Message[];
}

const dir = (home: string) => join(home, 'sessions');
const SAFE_ID = /^[0-9]{13}-[a-z0-9]{6}$/;

export function newSessionId(now = Date.now()): string {
  return `${now}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
}

/** The first thing the person asked, as the session's name. */
export function sessionTitle(messages: Message[]): string {
  for (const message of messages) {
    if (message.role !== 'user') continue;
    // Skips the SHIPLUA.md notes that open a conversation.
    const text = message.content.find(
      (block) =>
        block.type === 'text' && !block.text.startsWith("The person's notes for this game"),
    );
    if (text && text.type === 'text' && text.text.trim()) {
      return text.text.trim().replace(/\s+/g, ' ').slice(0, 70);
    }
  }
  return 'Untitled';
}

export function saveSession(home: string, id: string, messages: Message[], now = new Date()): void {
  if (!SAFE_ID.test(id) || messages.length === 0) return;
  try {
    mkdirSync(dir(home), { recursive: true, mode: 0o700 });
    const file: SessionFile = {
      id,
      title: sessionTitle(messages),
      updatedAt: now.toISOString(),
      turns: messages.filter((m) => m.role === 'user').length,
      messages,
    };
    writeFileSync(join(dir(home), `${id}.json`), JSON.stringify(file), { mode: 0o600 });
    const old = readdirSync(dir(home))
      .filter((name) => name.endsWith('.json'))
      .sort()
      .reverse()
      .slice(KEEP);
    for (const name of old) rmSync(join(dir(home), name), { force: true });
  } catch {
    // Saving is a convenience; a read-only home must not break the chat.
  }
}

export function listSessions(home: string, limit = 10): SessionSummary[] {
  let names: string[];
  try {
    names = readdirSync(dir(home)).filter((name) => name.endsWith('.json'));
  } catch {
    return [];
  }
  const out: SessionSummary[] = [];
  for (const name of names.sort().reverse().slice(0, limit)) {
    const session = loadSession(home, name.slice(0, -5));
    if (session) {
      out.push({
        id: session.id,
        title: session.title,
        updatedAt: session.updatedAt,
        turns: session.turns,
      });
    }
  }
  return out;
}

export function loadSession(home: string, id: string): SessionFile | null {
  if (!SAFE_ID.test(id)) return null;
  try {
    const file = JSON.parse(readFileSync(join(dir(home), `${id}.json`), 'utf8')) as SessionFile;
    if (!Array.isArray(file.messages)) return null;
    return file;
  } catch {
    return null;
  }
}
