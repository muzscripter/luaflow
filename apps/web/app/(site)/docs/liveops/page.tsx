import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'LiveOps' };

export default function LiveOpsDocs() {
  return (
    <>
      <PageHeader
        eyebrow="Optimize"
        title="LiveOps"
        lead="Events, sales and seasons on one calendar, each with an owner and the prep that has to be done."
      />
      <Prose className="mt-10">
        <p>
          Open <strong>LiveOps</strong> from the studio menu. <strong>New event</strong> asks for a
          name, a start and an end. You can set an owner, a reminder (1 hour, 1 day or 3 days
          before), one experience or the whole studio, and an update it ships with.
        </p>
        <p>
          The calendar and the list show where each event is: upcoming, live now, ended and waiting
          for a review, completed, or canceled. Readiness comes from the tasks linked to the event:
          how many are done, blocked, overdue or still unassigned, and whether the event has an
          owner and a promotion plan.
        </p>
        <h2>On the event</h2>
        <ul>
          <li>Add prep tasks on the event, or link an existing task to it from the task.</li>
          <li>
            The promotion plan is where the team writes thumbnail swaps, group shouts and the update
            log.
          </li>
          <li>
            After the event ends, the review is for what happened and what to do differently next
            time.
          </li>
        </ul>
        <Callout title="The calendar does not change the game">
          LiveOps is the plan and the task list. It does not publish a place or turn an event on in
          Roblox. A person still ships the update. The{' '}
          <Link href="/docs/update-planner">update planner</Link> can propose a lead-up event; you
          accept it before it is created.
        </Callout>
      </Prose>
    </>
  );
}
