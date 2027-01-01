import { useState } from 'react';
import { RowTitle } from '@/components/RowTitle';
import { InlineTarget } from '@/components/tappable';
import { cn } from '@/lib/utils';
import { ExerciseHistory } from './ExerciseHistory';
import { usePlanContext } from './planContext';

/** The name of an exercise in the sheet; a click opens its window. */
export function ExerciseName({ name, struck = false }: { name: string; struck?: boolean }) {
  const context = usePlanContext();
  const [open, setOpen] = useState(false);
  // The arrow of a row that stands in for another exercise is not part of the name.
  const plain = name.replace(/^↳ /, '');
  return (
    <>
      <InlineTarget className="max-w-full text-left" aria-label={plain} onClick={() => setOpen(true)}>
        <RowTitle text={name} still className={cn(struck && 'text-muted-foreground line-through')} />
      </InlineTarget>
      {open && context && <ExerciseHistory name={plain} context={context} onClose={() => setOpen(false)} />}
    </>
  );
}
