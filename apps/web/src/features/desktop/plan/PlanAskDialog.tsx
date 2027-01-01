import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { PlanPlace } from '@/db/plan';
import type { FoundDish } from '@/features/foods/foodPick';
import { fmtDayLong } from '@/lib/format';
import { FoodSearch } from './FoodSearch';
import { PickTop } from './PickTop';

/** "Planen": fills one cell of the week with a dish, a note or what was copied. */
export function PlanAskDialog({
  at,
  mealName,
  times,
  clip,
  onClose,
  onDish,
  onNote,
  onPaste,
}: {
  at: PlanPlace | null;
  mealName: string;
  times: (key: string) => number;
  /** The name of what was copied. */
  clip: string | null;
  onClose: () => void;
  onDish: (at: PlanPlace, dish: FoundDish) => void;
  onNote: (at: PlanPlace, text: string) => void;
  onPaste: (at: PlanPlace) => void;
}) {
  return (
    <Dialog open={at !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton
        className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {at && (
          <>
            <DialogTitle className="px-4 pt-3 pr-12 text-sm leading-5">
              {mealName}, {fmtDayLong(at.date)}
            </DialogTitle>
            <FoodSearch
              focus
              className="h-[min(38rem,calc(100dvh-6rem))]"
              times={times}
              onPick={(dish) => onDish(at, dish)}
              onNothing={(text) => onNote(at, text)}
              top={(query) => (
                <PickTop
                  query={query}
                  onNote={(text) => onNote(at, text)}
                  paste={clip === null ? null : { name: clip, onPaste: () => onPaste(at) }}
                />
              )}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
