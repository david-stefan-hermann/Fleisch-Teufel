import { DashCard } from '@/components/desktop/DashGrid';
import { IconAdd, IconWeight } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { useShell } from '../frame/shellContext';

/** The first start of a new account: what to do instead of a page of zeros. */
export function StartTile() {
  const { openLog, openWeight } = useShell();
  return (
    <DashCard span={12}>
      <EmptyState icon={<IconAdd />} title="Noch nichts eingetragen">
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => openLog()}>
            <IconAdd aria-hidden />
            Essen eintragen
          </Button>
          <Button variant="outline" onClick={openWeight}>
            <IconWeight aria-hidden />
            Gewicht eintragen
          </Button>
        </div>
      </EmptyState>
    </DashCard>
  );
}
