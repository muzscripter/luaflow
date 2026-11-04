'use client';

import { STUDIO_MODULES, type StudioModuleId } from '@luaflow/contracts';
import { OnSwitch } from '@/components/agents/on-switch';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { Panel } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { useSetStudioModule, useStudioModules } from '@/lib/modules';

const GROUPS = ['Grow', 'Analyze', 'Build'] as const;

/** The Modules library: optional parts of shipLua a studio turns on or off. */
export default function ModulesPage() {
  const { org, csrfToken, can } = useOrg();
  const modules = useStudioModules(org.id);
  const set = useSetStudioModule(org.id, csrfToken);
  const toast = useToast();
  const canEdit = can('org.update');

  function toggle(id: StudioModuleId, enabled: boolean, name: string) {
    set.mutate(
      { id, enabled },
      {
        onSuccess: () => toast.success(`${name} turned ${enabled ? 'on' : 'off'}`),
        onError: (error) => toast.fromError(error, `${name} was not changed`),
      },
    );
  }

  return (
    <>
      <PageHeader
        title="Modules"
        description="Turn off what your studio doesn’t use, so menus show only what matters. Turning a module off hides it for everyone in the studio; nothing is deleted, and turning it back on brings everything back."
      />
      <PageBody className="space-y-6">
        <QueryState query={modules}>
          {(items) => (
            <>
              {canEdit ? null : (
                <p className="text-sm text-fg-2">
                  Only owners and admins can turn modules on or off.
                </p>
              )}
              {GROUPS.map((group) => (
                <Panel key={group} title={group}>
                  <ul className="divide-y divide-line">
                    {STUDIO_MODULES.filter((m) => m.group === group).map((module) => {
                      const enabled = items.find((i) => i.id === module.id)?.enabled ?? true;
                      const pending = set.isPending && set.variables?.id === module.id;
                      return (
                        <li key={module.id} className="flex items-start gap-4 py-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-fg">{module.name}</p>
                            <p className="mt-0.5 text-xs text-fg-2">{module.summary}</p>
                          </div>
                          <OnSwitch
                            checked={enabled}
                            label={`${module.name} ${enabled ? 'on' : 'off'}`}
                            disabled={!canEdit}
                            pending={pending}
                            onChange={(next) => toggle(module.id, next, module.name)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
              ))}
            </>
          )}
        </QueryState>
      </PageBody>
    </>
  );
}
