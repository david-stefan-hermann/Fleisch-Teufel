/**
 * What went wrong on a shopping page and the person has to know (`ProblemNote`): one at a time per page, the newest. A page
 * is a list's id or `ALL_LISTS`, so a note stands where it happened, also when the person has left meanwhile.
 */
const problems = new Map<string, string>();
const listeners = new Set<() => void>();

/** Null: nothing is wrong any more. */
export function showProblem(scope: string, message: string | null): void {
  if (message === null) problems.delete(scope);
  else problems.set(scope, message);
  listeners.forEach((l) => l());
}

export const problemStore = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  get: (scope: string) => problems.get(scope) ?? null,
};
