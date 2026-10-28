import { Children, Fragment, isValidElement, type ReactNode } from 'react';

export type SelectOption = {
  value: string;
  label: string;
  disabled: boolean;
};

export type SelectOptionGroup = {
  /** Set for an `<optgroup>`. Loose options share a group with no label. */
  label: string | null;
  options: SelectOption[];
};

function optionText(node: ReactNode): string {
  if (node === undefined || node === null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(optionText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return optionText(node.props.children);
  return '';
}

/**
 * Reads `<option>` and `<optgroup>` children into plain groups. The themed menu renders these
 * instead of the native popup, which stays white with unreadable light text in dark mode.
 */
export function readSelectOptions(children: ReactNode): SelectOptionGroup[] {
  const groups: SelectOptionGroup[] = [];
  const loose: SelectOption[] = [];

  function flush() {
    if (loose.length === 0) return;
    groups.push({ label: null, options: loose.splice(0) });
  }

  function walk(nodes: ReactNode, groupDisabled: boolean, into: SelectOption[] | null) {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return;
      if (child.type === Fragment) {
        walk((child.props as { children?: ReactNode }).children, groupDisabled, into);
        return;
      }
      if (child.type === 'optgroup') {
        if (!into) flush();
        const props = child.props as { label?: string; disabled?: boolean; children?: ReactNode };
        const options: SelectOption[] = [];
        walk(props.children, groupDisabled || Boolean(props.disabled), options);
        groups.push({ label: props.label ?? null, options });
        return;
      }
      if (child.type === 'option') {
        const props = child.props as {
          value?: string | number | readonly string[];
          disabled?: boolean;
          children?: ReactNode;
        };
        const label = optionText(props.children).replace(/\s+/g, ' ').trim();
        const raw = props.value;
        const value =
          raw === undefined || raw === null
            ? label
            : Array.isArray(raw)
              ? String(raw[0] ?? '')
              : String(raw);
        const option: SelectOption = {
          value,
          label: label || value,
          disabled: groupDisabled || Boolean(props.disabled),
        };
        if (into) into.push(option);
        else loose.push(option);
      }
    });
  }

  walk(children, false, null);
  flush();
  return groups;
}

export function flatSelectOptions(groups: readonly SelectOptionGroup[]): SelectOption[] {
  return groups.flatMap((group) => group.options);
}
