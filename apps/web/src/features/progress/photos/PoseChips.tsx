import { MAX_POSES, offeredPoses, samePose, type ProgressPhoto } from '@ft/shared';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { NameDialog } from '@/components/NameDialog';
import { ChoiceChips } from '@/components/ChoiceChips';
import { Field } from '@/components/Field';
import { addPose, setPhotoPose } from '@/db/progressPhotos';
import { useSubmitting } from '@/hooks/useSubmitting';
import { useOfferedPoses } from './hooks';

/**
 * The pose of a photo: the offered poses as chips (a tap sets it, a tap on the active one takes it
 * off), the photo's own pose at the end when it left the list, and "+ Pose" for a new one, which goes
 * into the list and onto this photo.
 */
export function PoseChips({ photo }: { photo: ProgressPhoto }) {
  const db = useDb();
  const offered = useOfferedPoses();
  const { run, busy } = useSubmitting();
  const [adding, setAdding] = useState(false);
  if (!offered) return null;
  const poses = offeredPoses(offered, photo.pose);
  return (
    <>
      <Field label="Pose">
        <ChoiceChips
          label="Pose wählen"
          options={poses.map((pose) => ({ value: pose, label: pose }))}
          value={photo.pose === null ? null : (poses.find((p) => samePose(p, photo.pose!)) ?? null)}
          allowNone
          disabled={busy}
          onChange={(pose) => void run(() => setPhotoPose(db, photo.id, pose))}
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
        onConfirm={async (name) => {
          const pose = await addPose(db, name);
          if (pose === null) {
            notify.error(`Höchstens ${MAX_POSES} Posen`);
            return;
          }
          await setPhotoPose(db, photo.id, pose);
        }}
      />
    </>
  );
}
