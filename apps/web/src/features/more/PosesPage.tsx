import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { MAX_POSES } from '@ft/shared';
import { useDb } from '@/app/session';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { NameDialog } from '@/components/NameDialog';
import { Page, Section } from '@/components/Page';
import { dashedAddClass } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { addPose, removePose } from '@/db/progressPhotos';
import { useOfferedPoses } from '@/features/progress/photos/hooks';
import { cn } from '@/lib/utils';

/**
 * Mehr → Posen: the poses offered for progress photos, one list. Deleting one only takes it out of
 * the choice (photos keep their pose, the filters show every pose that occurs); every change is
 * saved at once.
 */
export function PosesPage() {
  const db = useDb();
  const poses = useOfferedPoses();
  // The name stays while the dialog fades out.
  const [removal, setRemoval] = useState({ open: false, name: '' });
  const [adding, setAdding] = useState(false);
  const full = (poses?.length ?? 0) >= MAX_POSES;
  return (
    <Page title="Posen" back="/more" withTabBar={false}>
      {poses && (
        <Section title="Posen">
          <ul className="divide-y divide-border/70">
            {poses.map((name) => (
              <li key={name} className="flex min-h-12 items-center gap-2 pr-2 pl-4">
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`„${name}“ löschen`}
                  onClick={() => setRemoval({ open: true, name })}
                >
                  <Trash2 className="size-[18px] text-destructive" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
          <div className="p-4 pt-2">
            <button
              type="button"
              className={cn(dashedAddClass, 'h-11')}
              disabled={full}
              onClick={() => setAdding(true)}
            >
              <Plus className="size-4" aria-hidden />
              Pose hinzufügen
            </button>
          </div>
        </Section>
      )}
      <ConfirmDialog
        open={removal.open}
        onOpenChange={(open) => setRemoval((r) => ({ ...r, open }))}
        title={`„${removal.name}“ löschen?`}
        description="Fotos mit dieser Pose behalten sie."
        confirmLabel="Löschen"
        destructive
        onConfirm={() => removePose(db, removal.name)}
      />
      <NameDialog
        open={adding}
        onOpenChange={setAdding}
        title="Neue Pose"
        confirmLabel="Speichern"
        defaultName=""
        maxLength={30}
        onConfirm={async (name) => {
          if ((await addPose(db, name)) === null) toast.error(`Höchstens ${MAX_POSES} Posen.`);
        }}
      />
    </Page>
  );
}
