/** What went wrong on the shopping pages and the person has to know (`ProblemNote`); one at a time, the newest. */
let problem: string | null = null;
const listeners = new Set<() => void>();

export function showProblem(message: string | null): void {
  problem = message;
  listeners.forEach((l) => l());
}

export const problemStore = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  get: () => problem,
};
