import { RowTitle } from '@/components/RowTitle';
import { cn } from '@/lib/utils';

/** The name of an exercise in the sheet. */
export function ExerciseName({ name, struck = false }: { name: string; struck?: boolean }) {
  return <RowTitle text={name} still className={cn(struck && 'text-muted-foreground line-through')} />;
}
