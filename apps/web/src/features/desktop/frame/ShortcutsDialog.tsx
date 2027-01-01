import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { ListHeading } from '@/components/Page';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Kbd, MOD } from '@/components/desktop/Kbd';
import { useFeatures } from '@/app/session';
import { pagesFor } from './navigation';

const GENERAL: [string[], string][] = [
  [[MOD, 'K'], 'Suchen oder springen'],
  [['E'], 'Eintragen'],
  [['E', 'E'], 'Essen eintragen'],
  [['E', 'G'], 'Gewicht eintragen'],
  [['E', 'T'], 'Training eintragen'],
  [[','], 'Zeitraum oder Tag zurück'],
  [['.'], 'Zeitraum oder Tag vor'],
  [['↑', '↓'], 'Zeilen einer Tabelle'],
  [['←', '→'], 'Tage im Diagramm'],
  [['Leertaste'], 'Zeile auswählen'],
  [[MOD, 'A'], 'Alles auswählen'],
  [[MOD, 'C'], 'Auswahl kopieren'],
  [[MOD, 'V'], 'Einfügen'],
  [[MOD, 'Z'], 'Rückgängig'],
  [['Entf'], 'Auswahl löschen'],
  [['Esc'], 'Schließen, Auswahl aufheben'],
  [['?'], 'Diese Übersicht'],
];

function Part({ title, rows }: { title: string; rows: readonly [string[], string][] }) {
  return (
    <div>
      <ListHeading inset>{title}</ListHeading>
      <KeyValueList dense aria-label={title}>
        {rows.map(([keys, text]) => (
          <KeyValueRow
            key={text}
            label={text}
            value={
              <span className="flex justify-end gap-1">
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
            }
          />
        ))}
      </KeyValueList>
    </div>
  );
}

/** All keys at a glance ("?"). */
export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pages = pagesFor(useFeatures());
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Tasten</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="grid grid-cols-2 gap-x-10">
            <Part title="Überall" rows={GENERAL} />
            <Part title="Seiten" rows={pages.map((p) => [['G', p.key.toUpperCase()], p.title])} />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Schließen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
