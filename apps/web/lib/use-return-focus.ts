import { useRef } from 'react';

/**
 * Focus for dialogs opened without a Radix `Dialog.Trigger` (a shortcut, a button elsewhere):
 * remembers what had focus as the dialog opens and gives it back on close. Pass the result to
 * `Dialog.Content`'s `onCloseAutoFocus`.
 */
export function useReturnFocus(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  // Read during render: by the time effects run, the dialog has already taken focus.
  if (open && !wasOpen.current && typeof document !== 'undefined') {
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }
  wasOpen.current = open;
  return (event: Event) => {
    const target = opener.current;
    if (target?.isConnected) {
      event.preventDefault();
      target.focus();
    }
  };
}
