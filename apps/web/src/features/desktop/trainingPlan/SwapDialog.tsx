/** The values of an exercise that stands on an earlier day only with its name: done instead of another one, or only that day. */
import { cleanLoad, cleanReps, setLabel, shownSets, type SessionRow } from '@ft/shared';
import { SheetCell, SheetValues } from '@/components/desktop/SheetGrid';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { CellText } from '@/db/trainingPlan';
import { loadText } from './loads';

export function SwapDialog({
  row,
  onType,
  onClose,
}: {
  row: SessionRow;
  onType: (key: string, typed: Partial<CellText>) => void;
  onClose: () => void;
}) {
  const by = shownSets(row);
  const keys = Object.keys(by.sets);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xs" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{by.name}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <SheetValues
            label={by.name}
            units={['kg', 'Wdh.']}
            lines={(keys.length ? keys.sort() : ['1']).map((key) => {
              const cell = by.sets[key];
              const said = `${by.name}, ${setLabel(key)}`;
              return {
                id: key,
                mark: setLabel(key),
                cells: [
                  <SheetCell
                    key="l"
                    label={`${said}, Last`}
                    value={cell?.l ?? ''}
                    clean={(t) => cleanLoad(t)}
                    format={loadText}
                    onCommit={(l) => l !== (cell?.l ?? '') && onType(key, { l })}
                  />,
                  <SheetCell
                    key="r"
                    label={`${said}, Wiederholungen`}
                    value={cell?.r ?? ''}
                    numeric
                    clean={cleanReps}
                    onCommit={(r) => r !== (cell?.r ?? '') && onType(key, { r })}
                  />,
                ],
              };
            })}
          />
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Fertig</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
