import { Callout } from '@/components/Callout';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Shown in an editor whose record changed on another device while this device holds unsaved
 * changes: the person decides whether to start from the new state or keep what they typed. `logging`: on a
 * page that logs a saved thing ("Meal eintragen", "Training eintragen"), whose choices are for this logging only.
 */
export function ConflictBanner({
  onReload,
  onKeep,
  logging = false,
  children,
}: {
  onReload: () => void;
  onKeep: () => void;
  logging?: boolean;
  /** The text; default: the editor's (unsaved changes would overwrite the new state), with `logging` the log pages'. */
  children?: ReactNode;
}) {
  return (
    <Callout
      tone="warn"
      // An alert is read when it appears; a status inserted with its text is often not.
      role="alert"
      className="mb-4"
      actions={
        <>
          <Button variant="outline" size="sm" onClick={onReload}>
            Neu laden
          </Button>
          <Button variant="ghost" size="sm" onClick={onKeep}>
            Meine Änderungen behalten
          </Button>
        </>
      }
    >
      {children ??
        (logging
          ? 'Auf einem anderen Gerät geändert. Deine Auswahl hier stammt vom alten Stand'
          : 'Auf einem anderen Gerät geändert. Deine Änderungen hier sind noch nicht übernommen und würden den neuen Stand überschreiben')}
    </Callout>
  );
}
