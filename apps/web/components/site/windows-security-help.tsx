import { ShieldAlert } from 'lucide-react';
import { WINDOWS_SECURITY_HELP } from '@luaflow/contracts';

/** The Windows Security help from the shared constant, as a docs callout with numbered steps. */
export function WindowsSecurityHelp() {
  return (
    <aside className="my-6 flex gap-3 rounded-lg bg-surface p-4 text-sm leading-6 hairline">
      <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-2" />
      <div className="min-w-0">
        <p className="font-medium text-fg">{WINDOWS_SECURITY_HELP.title}</p>
        <p className="mt-1 text-fg-2">{WINDOWS_SECURITY_HELP.intro}</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-fg-2">
          {WINDOWS_SECURITY_HELP.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
