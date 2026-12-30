import type { SyncTable } from '@ft/shared';

export interface UndoRecord {
  table: SyncTable;
  id: string;
}

/**
 * What can be taken back on a page without a toast for it: the newest first, one after the other, as with "Widerrufen"
 * of the system. In memory, until the app is closed (its owner may put back what it kept: `putBack`). A `scope` (the id of a list) keeps apart what does not belong
 * together: only what the page shows is taken back there.
 */
export interface UndoEntry {
  /** What was done, in the words of a toast: „„Milch“ gelöscht“. */
  label: string;
  undo: () => Promise<unknown>;
  /** The records it writes, so the page can bring what came back into sight. */
  records?: readonly UndoRecord[];
}

const MOST = 50;

export class UndoHistory {
  private readonly scopes = new Map<string, readonly UndoEntry[]>();
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly last = (scope: string): UndoEntry | null => this.scopes.get(scope)?.at(-1) ?? null;

  add(scope: string, entry: UndoEntry) {
    this.set(scope, [...(this.scopes.get(scope) ?? []), entry].slice(-MOST));
  }

  /** Puts what was kept from before the app was started under what was done since. */
  putBack(scope: string, entries: readonly UndoEntry[]) {
    this.set(scope, [...entries, ...(this.scopes.get(scope) ?? [])].slice(-MOST));
  }

  /** Takes this one back (the one that was shown, whatever came since). It stays when that fails. */
  async run(scope: string, entry: UndoEntry): Promise<void> {
    if (!this.scopes.get(scope)?.includes(entry)) return;
    await entry.undo();
    this.set(
      scope,
      this.scopes.get(scope)!.filter((e) => e !== entry),
    );
  }

  private set(scope: string, entries: readonly UndoEntry[]) {
    this.scopes.set(scope, entries);
    this.listeners.forEach((l) => l());
  }
}
