import { useSyncExternalStore } from 'react';
import { Callout } from '@/components/Callout';
import { problemStore, showProblem } from './problem';

/**
 * A failure (the AI could not sort, the storage is full) as a note at the foot of a shopping page, over its field or
 * buttons: it lies on nothing, and stays until it is closed. `scope`: the page, a list's id or `ALL_LISTS`.
 */
export function ProblemNote({ scope }: { scope: string }) {
  const problem = useSyncExternalStore(problemStore.subscribe, () => problemStore.get(scope));
  if (problem === null) return null;
  return (
    <Callout tone="error" onClose={() => showProblem(scope, null)}>
      {problem}
    </Callout>
  );
}
