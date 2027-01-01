import { hasPose, MAX_POSES, offeredPoses, samePose, type ProgressPhoto } from '@ft/shared';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { NameDialog } from '@/components/NameDialog';
import { ChoiceChips } from '@/components/ChoiceChips';
import { Field } from '@/components/Field';
import { changing } from '@/db/change';
import { addPose, setPhotoPose } from '@/db/progressPhotos';
import { useSubmitting } from '@/hooks/useSubmitting';
import { MessageError } from '@/lib/api';
import { notifyChanged } from '@/lib/notifyChanged';
import { useOfferedPoses } from './hooks';

const FULL = `Höchstens ${MAX_POSES} Posen`;

/**
 * The pose of a photo: the offered poses as chips (a tap sets it, a tap on the active one takes it
 * off), the photo's own pose at the end when it left the list, and "+ Pose" for a new one, which goes
 * into the list and onto this photo. A full list refuses a new name under the field. `undoable` (computer): each
 * change of the photo's pose has "Rückgängig".
 */
export function PoseChips({ photo, undoable = false }: { photo: ProgressPhoto; undoable?: boolean }) {
  const db = useDb();
  const offered = useOfferedPoses();
  const { run, busy } = useSubmitting();
  const [adding, setAdding] = useState(false);
  if (!offered) return null;
  const poses = offeredPoses(offered, photo.pose);
  async function set(pose: string | null) {
    if (!undoable) return setPhotoPose(db, photo.id, pose);
    const change = await changing(db, [db.progressPhotos], () => setPhotoPose(db, photo.id, pose));
    if (change.length > 0) notifyChanged(db, 'Pose', change);
  }
  return (
    <>
      <Field label="Pose">
        <ChoiceChips
          label="Pose wählen"
          options={poses.map((pose) => ({ value: pose, label: pose }))}
          value={photo.pose === null ? null : (poses.find((p) => samePose(p, photo.pose!)) ?? null)}
          allowNone
          disabled={busy}
          onChange={(pose) => void run(() => set(pose))}
          add={{ label: 'Pose', onAdd: () => setAdding(true) }}
        />
      </Field>
      <NameDialog
        open={adding}
        onOpenChange={setAdding}
        title="Neue Pose"
        confirmLabel="Speichern"
        defaultName=""
        maxLength={30}
        // A pose that is offered already is only put onto the photo, also with a full list.
        refusal={(name) => (hasPose(offered, name) || offered.length < MAX_POSES ? null : FULL)}
        onConfirm={async (name) => {
          const pose = await addPose(db, name);
          // Filled from another device since the check: the dialog stays open (toast).
          if (pose === null) throw new MessageError(FULL);
          await set(pose);
        }}
      />
    </>
  );
}
