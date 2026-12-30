import type { SyncTable } from '@ft/shared';

export interface UndoRecord {
  table: SyncTable;
  id: string;
}

export interface UndoEntry {
  /** What was done, in the words of a toast: „„Milch“ gelöscht“. */
  label: string;
  /** Takes it back; false when it left nothing that could be done once more. */
  undo: () => Promise<boolean>;
  /** Does it once more after `undo`; false when it changed nothing that could be taken back again. */
  redo: () => Promise<boolean>;
  /** The records it writes, so the page can bring what came back or changed into sight. */
  records: readonly UndoRecord[];
}

const MOST = 50;

/**
 * What can be taken back on a page without a toast for it, and done once more: the newest first, one after the other, as
 * with "Widerrufen" and "Wiederholen" of the system. In memory, until the app is closed (its owner may put back what it
 * kept: `putBack`). A `scope` (the id of a list) keeps apart what does not belong together: only what the page shows is
 * taken back there.
 */
export class UndoHistory {
  private readonly done = new Map<string, readonly UndoEntry[]>();
  private readonly undone = new Map<string, readonly UndoEntry[]>();
  /** Being taken back or done once more right now: a second call meanwhile (another tap, a toast) does nothing. */
  private readonly running = new Set<UndoEntry>();
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly last = (scope: string): UndoEntry | null => this.done.get(scope)?.at(-1) ?? null;
  /** What was taken back last. */
  readonly lastUndone = (scope: string): UndoEntry | null => this.undone.get(scope)?.at(-1) ?? null;

  /** Something new was done: what was taken back before it cannot be done once more. */
  add(scope: string, entry: UndoEntry) {
    this.undone.delete(scope);
    this.put(this.done, scope, entry);
    this.tell();
  }

  /** Puts what was kept from before the app was started under what was done since. */
  putBack(scope: string, entries: readonly UndoEntry[]) {
    this.done.set(scope, [...entries, ...(this.done.get(scope) ?? [])].slice(-MOST));
    this.tell();
  }

  /** Takes this one back (the one that was shown, whatever came since). It stays when that fails. */
  async run(scope: string, entry: UndoEntry): Promise<void> {
    if (!this.done.get(scope)?.includes(entry)) return;
    await this.alone(entry, async () => {
      const again = await entry.undo();
      this.drop(this.done, scope, entry);
      if (again) this.put(this.undone, scope, entry);
    });
  }

  /** Does this one, which was taken back, once more. It stays when that fails. */
  async redo(scope: string, entry: UndoEntry): Promise<void> {
    if (!this.undone.get(scope)?.includes(entry)) return;
    await this.alone(entry, async () => {
      const again = await entry.redo();
      this.drop(this.undone, scope, entry);
      if (again) this.put(this.done, scope, entry);
    });
  }

  private async alone(entry: UndoEntry, step: () => Promise<void>) {
    if (this.running.has(entry)) return;
    this.running.add(entry);
    try {
      await step();
    } finally {
      this.running.delete(entry);
    }
    this.tell();
  }

  private put(stack: Map<string, readonly UndoEntry[]>, scope: string, entry: UndoEntry) {
    stack.set(scope, [...(stack.get(scope) ?? []), entry].slice(-MOST));
  }

  private drop(stack: Map<string, readonly UndoEntry[]>, scope: string, entry: UndoEntry) {
    stack.set(
      scope,
      (stack.get(scope) ?? []).filter((e) => e !== entry),
    );
  }

  private tell() {
    this.listeners.forEach((l) => l());
  }
}
