import { useSyncExternalStore } from 'react';
import { Callout } from '@/components/Callout';
import { problemStore, showProblem } from './problem';

/**
 * A failure (the AI could not sort, the storage is full) as a note at the foot of a shopping page, over its field or
 * buttons: it lies on nothing, and stays until it is closed.
 */
export function ProblemNote() {
  const problem = useSyncExternalStore(problemStore.subscribe, problemStore.get);
  if (problem === null) return null;
  return (
    <Callout tone="error" onClose={() => showProblem(null)}>
      {problem}
    </Callout>
  );
}
