import type { ReactNode } from 'react';
import { IconDelete } from '@/components/icons';
import { Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { fmt0 } from '@/lib/format';

/**
 * One ingredient in an editor (saved meal, diary group, AI review): a card with the name (and brand), a
 * `badge` under it (the AI's confidence), kcal and the trash in the head; `children` below (the food
 * choice, `AmountEditor`, `NutrientsDisclosure`). The trash is the red one of `EditableNameList`.
 */
export function IngredientCard({
  name,
  brand,
  badge,
  kcal,
  removable = true,
  onRemove,
  children,
}: {
  name: string;
  brand?: string | null;
  badge?: ReactNode;
  kcal: number;
  /** The last ingredient cannot be removed: the trash stays, disabled. */
  removable?: boolean;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <Section>
      <SectionBody className="grid-cols-[minmax(0,1fr)]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold break-words">{name}</div>
            {brand && <div className="text-xs break-words text-muted-foreground">{brand}</div>}
            {badge && <div className="mt-1 flex flex-wrap gap-1">{badge}</div>}
          </div>
          {/* The end line (`RowEnd` in `components/tappable.tsx`): `-mr-2` lets the 44 px trash end 8 px
              before the card edge, so its glyph centre lies 30 px from it like the arrow of
              "Nährwerte" below; its 46 px hit area keeps 7 px. Marked for the end line check
              (`e2e/rowEnds.ts`). */}
          <div className="-mr-2 flex shrink-0 items-center gap-1" data-head-action="">
            <span className="tabular font-semibold">{fmt0(kcal)} kcal</span>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={`${name} entfernen`}
              disabled={!removable}
              onClick={onRemove}
            >
              <IconDelete className="size-5 text-destructive" aria-hidden />
            </Button>
          </div>
        </div>
        {children}
      </SectionBody>
    </Section>
  );
}
