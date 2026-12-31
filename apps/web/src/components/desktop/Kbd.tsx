import type { ReactNode } from 'react';

/** A key ("E", "Strg K"): in menus, in the command palette and in the list of keys. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-muted px-1.5 font-sans text-micro font-medium text-muted-foreground">
      {children}
    </kbd>
  );
}
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);
/** The key that goes with letters for commands on this computer. */
export const MOD = isMac ? '⌘' : 'Strg';
