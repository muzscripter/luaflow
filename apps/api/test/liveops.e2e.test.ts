import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  signup,
  startTestApp,
  type Client,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  // No job transport: conversation answers run in-process with the demo model.
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

async function invite(owner: Client, orgId: string, invitee: Client, role: string) {
  const response = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
    email: invitee.email,
    role,
  });
  expect(response.statusCode, response.body).toBe(201);
  const token = lastMailToken(t, 'invitation');
  const accepted = await call(t, invitee, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
}

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

interface Event {
  id: string;
  name: string;
  phase: string;
  status: string;
  startsAt: string;
  readiness: { total: number; open: number; done: number };
  nextDeadline: string | null;
  owner: { userId: string } | null;
  tasks: { id: string; number: number; dueDate: string | null }[];
}

describe('LiveOps events', () => {
  it('plans an event with linked tasks, readiness, a briefing alert, a shift and a delete', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const developer = await signup(t);
    const viewer = await signup(t);
    await invite(owner, orgId, developer, 'DEVELOPER');
    await invite(owner, orgId, viewer, 'VIEWER');
    const me = (await call(t, owner, 'GET', '/v1/auth/me')).json<{ user: { id: string } }>().user;

    const backwards = await call(t, owner, 'POST', `/v1/orgs/${orgId}/liveops/events`, {
      name: 'Halloween',
      startsAt: hours(10),
      endsAt: hours(5),
    });
    expect(backwards.statusCode).toBe(400);

    const denied = await call(t, developer, 'POST', `/v1/orgs/${orgId}/liveops/events`, {
      name: 'Halloween',
      startsAt: hours(10),
      endsAt: hours(50),
    });
    expect(denied.statusCode).toBe(403);

    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/liveops/events`, {
      name: 'Halloween event',
      description: 'Pumpkin hunt across the map.',
      startsAt: hours(10),
      endsAt: hours(58),
      ownerId: me.id,
      promotionPlan: 'Thumbnail swap and a group shout the day before.',
      remindBeforeMinutes: 1440,
    });
    expect(created.statusCode, created.body).toBe(201);
    const event = created.json<{ event: Event }>().event;
    expect(event).toMatchObject({ phase: 'upcoming', status: 'PLANNED', owner: { userId: me.id } });
    expect(event.readiness.total).toBe(0);

    // Tasks link to the event; developers can do that, it is task work.
    const first = await call(t, developer, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'Model the pumpkins',
      eventId: event.id,
      dueDate: day(0),
    });
    expect(first.statusCode, first.body).toBe(201);
    const second = await call(t, developer, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'Write the shout',
      eventId: event.id,
      dueDate: day(1),
    });
    const secondId = second.json<{ task: { id: string } }>().task.id;
    await call(t, developer, 'PATCH', `/v1/orgs/${orgId}/tasks/${secondId}`, { status: 'DONE' });

    const filtered = await call(t, viewer, 'GET', `/v1/orgs/${orgId}/tasks?eventId=${event.id}`);
    expect(filtered.json<{ items: unknown[] }>().items).toHaveLength(2);

    const read = await call(t, viewer, 'GET', `/v1/orgs/${orgId}/liveops/events/${event.id}`);
    expect(read.statusCode).toBe(200);
    const detail = read.json<{ event: Event }>().event;
    expect(detail.readiness).toMatchObject({ total: 2, open: 1, done: 1 });
    expect(detail.nextDeadline).toBe(day(0));
    expect(detail.tasks).toHaveLength(2);

    // Starts within its reminder window with open prep work: the briefing says so.
    const briefing = await call(t, owner, 'GET', `/v1/orgs/${orgId}/command-center`);
    expect(
      briefing.json<{ attention: { kind: string; target: { eventId?: string } }[] }>().attention,
    ).toContainEqual(
      expect.objectContaining({ kind: 'event_soon', target: { type: 'event', eventId: event.id } }),
    );

    const listed = await call(t, viewer, 'GET', `/v1/orgs/${orgId}/liveops/events`);
    expect(listed.json<{ items: Event[] }>().items.map((item) => item.id)).toEqual([event.id]);

    // Push it a week: the event and its unfinished task move, the done task does not.
    const shifted = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/liveops/events/${event.id}/shift`,
      {
        days: 7,
      },
    );
    expect(shifted.statusCode, shifted.body).toBe(200);
    const moved = shifted.json<{ event: Event }>().event;
    expect(Date.parse(moved.startsAt) - Date.parse(event.startsAt)).toBe(7 * 86_400_000);
    expect(moved.tasks.map((task) => task.dueDate).sort()).toEqual([day(1), day(7)].sort());

    const completed = await call(
      t,
      owner,
      'PATCH',
      `/v1/orgs/${orgId}/liveops/events/${event.id}`,
      {
        status: 'COMPLETED',
        review: 'Ran smoothly.',
      },
    );
    expect(completed.json<{ event: Event }>().event.phase).toBe('completed');

    expect(
      (await call(t, developer, 'DELETE', `/v1/orgs/${orgId}/liveops/events/${event.id}`))
        .statusCode,
    ).toBe(403);
    expect(
      (await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/liveops/events/${event.id}`)).statusCode,
    ).toBe(204);
    // Its tasks stay on the board, unlinked.
    const after = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks`);
    expect(after.json<{ items: { eventId: string | null }[] }>().items).toEqual([
      expect.objectContaining({ eventId: null }),
      expect.objectContaining({ eventId: null }),
    ]);

    // Another studio cannot see or link to it.
    const outsider = await signup(t);
    const otherOrg = await createOrg(t, outsider);
    const again = await call(t, owner, 'POST', `/v1/orgs/${orgId}/liveops/events`, {
      name: 'Winter',
      startsAt: hours(100),
      endsAt: hours(200),
    });
    const winter = again.json<{ event: Event }>().event;
    expect(
      (
        await call(t, outsider, 'POST', `/v1/orgs/${otherOrg}/tasks`, {
          title: 'Steal it',
          eventId: winter.id,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await call(t, outsider, 'GET', `/v1/orgs/${orgId}/liveops/events/${winter.id}`)).statusCode,
    ).toBe(404);
  });
});

interface Conversation {
  id: string;
  title: string | null;
  pinned: boolean;
  answering: boolean;
  notes: string | null;
  context: { event: { id: string; name: string } | null };
  messages: { role: string; text: string; run: { status: string } | null }[];
  usage: { runsToday: number; runsPerDay: number; isMock: boolean; model: string | null };
}

async function waitForAnswer(client: Client, orgId: string, id: string): Promise<Conversation> {
  for (let i = 0; i < 100; i++) {
    const response = await call(t, client, 'GET', `/v1/orgs/${orgId}/conversations/${id}`);
    expect(response.statusCode, response.body).toBe(200);
    const conversation = response.json<{ conversation: Conversation }>().conversation;
    if (!conversation.answering) return conversation;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('no answer');
}

describe('conversations', () => {
  it('keeps a private, titled conversation with context, notes, pin, search and delete', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const colleague = await signup(t);
    await invite(owner, orgId, colleague, 'DEVELOPER');
    const event = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/liveops/events`, {
        name: 'Summer sale',
        startsAt: hours(30),
        endsAt: hours(80),
      })
    ).json<{ event: Event }>().event;

    const outsider = await signup(t);
    const otherOrg = await createOrg(t, outsider);
    const foreign = await call(t, outsider, 'POST', `/v1/orgs/${otherOrg}/conversations`, {
      text: 'Tell me about their event',
      eventId: event.id,
    });
    expect(foreign.statusCode).toBe(400);

    const started = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'What is left before the summer sale?',
      eventId: event.id,
    });
    expect(started.statusCode, started.body).toBe(202);
    const id = started.json<{ conversation: Conversation }>().conversation.id;

    const answered = await waitForAnswer(owner, orgId, id);
    expect(answered.title).toBe('Demo: What is left before the summer sale');
    expect(answered.notes).toMatch(/Demo notes/);
    expect(answered.context.event).toEqual({ id: event.id, name: 'Summer sale' });
    expect(answered.messages.map((message) => message.role)).toEqual(['USER', 'ASSISTANT']);
    expect(answered.messages[0]!.run?.status).toBe('SUCCEEDED');
    expect(answered.usage).toMatchObject({ isMock: true, runsPerDay: 100 });
    expect(answered.usage.runsToday).toBeGreaterThanOrEqual(1);

    const followUp = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/conversations/${id}/messages`,
      {
        text: 'And who owns it?',
      },
    );
    expect(followUp.statusCode, followUp.body).toBe(202);
    const second = await waitForAnswer(owner, orgId, id);
    expect(second.messages).toHaveLength(4);
    // A title the model gave is kept; it is not renamed every turn.
    expect(second.title).toBe('Demo: What is left before the summer sale');

    const renamed = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/conversations/${id}`, {
      title: 'Summer sale prep',
      pinned: true,
    });
    expect(renamed.json<{ conversation: Conversation }>().conversation).toMatchObject({
      title: 'Summer sale prep',
      pinned: true,
    });

    await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, { text: 'Anything overdue?' });
    const all = await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations`);
    const items = all.json<{ items: Conversation[] }>().items;
    expect(items).toHaveLength(2);
    expect(items[0]!.id).toBe(id); // pinned first

    const searched = await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations?q=who%20owns`);
    expect(searched.json<{ items: Conversation[] }>().items.map((item) => item.id)).toEqual([id]);

    // Conversations are private to the member who started them.
    expect(
      (await call(t, colleague, 'GET', `/v1/orgs/${orgId}/conversations`)).json<{
        items: unknown[];
      }>().items,
    ).toEqual([]);
    expect(
      (await call(t, colleague, 'GET', `/v1/orgs/${orgId}/conversations/${id}`)).statusCode,
    ).toBe(404);
    expect(
      (await call(t, colleague, 'DELETE', `/v1/orgs/${orgId}/conversations/${id}`)).statusCode,
    ).toBe(404);

    // Deleting the event clears the conversation's link instead of failing.
    expect(
      (await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/liveops/events/${event.id}`)).statusCode,
    ).toBe(204);
    const unlinked = await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations/${id}`);
    expect(unlinked.json<{ conversation: Conversation }>().conversation.context.event).toBeNull();

    expect(
      (await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/conversations/${id}`)).statusCode,
    ).toBe(204);
    expect((await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations/${id}`)).statusCode).toBe(
      404,
    );
  });
});
