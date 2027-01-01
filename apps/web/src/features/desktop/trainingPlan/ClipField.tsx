/** The field "3D-Übung" of an exercise: which clip it shows, search one, remove it. */
import { useState } from 'react';
import { Exercise3D } from '@/components/desktop/Exercise3D';
import { Field } from '@/components/Field';
import { IconClose } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { clipFor, useCatalog } from '@/lib/exerciseCatalog';
import { ExercisePick } from './ExercisePick';

export function ClipField({
  name,
  clip: stored,
  onChange,
}: {
  name: string;
  clip: string | null;
  /** `''`: none, on purpose. */
  onChange: (clip: string) => void;
}) {
  const catalog = useCatalog();
  const [open, setOpen] = useState(false);
  if (catalog === null) return null;
  const clip = clipFor(name, stored, catalog);
  const entry = catalog?.find((e) => e.id === clip);
  return (
    <Field label="3D-Übung">
      <div className="flex items-center gap-2">
        <Exercise3D variant="mini" clip={clip} entry={entry} />
        <Button
          variant="outline"
          size="field"
          className="min-w-0 flex-1 justify-start text-left font-normal"
          title={entry?.name}
          onClick={() => setOpen(true)}
        >
          <span className="min-w-0 truncate">{entry?.name ?? (clip ? '' : 'Keine')}</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="3D-Übung entfernen"
          title="3D-Übung entfernen"
          disabled={!clip}
          onClick={() => onChange('')}
        >
          <IconClose />
        </Button>
      </div>
      {open && (
        <ExercisePick
          title="3D-Übung"
          current={clip}
          onCatalog={(e) => {
            onChange(e.id);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </Field>
  );
}
