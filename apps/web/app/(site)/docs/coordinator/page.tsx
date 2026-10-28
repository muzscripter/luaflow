import { permanentRedirect } from 'next/navigation';

/** Stable alias; canonical docs stay at /docs/update-planner. */
export default function CoordinatorDocsRedirect() {
  permanentRedirect('/docs/update-planner');
}
