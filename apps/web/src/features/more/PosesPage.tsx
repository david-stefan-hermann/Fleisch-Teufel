import { hasPose, MAX_POSES } from '@ft/shared';
import { useDb } from '@/app/session';
import { EditableNamesPage } from '@/components/EditableNameList';
import { addPose, removePose, renamePose, restorePose, restorePoseRename } from '@/db/progressPhotos';
import { useOfferedPoses } from '@/features/progress/photos/hooks';

const FULL = `Höchstens ${MAX_POSES} Posen`;

/**
 * Mehr → Posen: the same page as Mehr → Mahlzeiten-Namen (`EditableNamesPage`), one list. Deleting a
 * pose only takes it out of the choice (photos keep their pose, the filters show every pose that
 * occurs); renaming moves the photos that carry it along (a corrected typo leaves one filter), with
 * undo of both. Every change is saved at once.
 */
export function PosesPage() {
  const db = useDb();
  const poses = useOfferedPoses();
  if (!poses) return null;
  return (
    <EditableNamesPage
      title="Posen"
      noun="Pose"
      names={poses}
      maxLength={30}
      full={poses.length >= MAX_POSES}
      empty="Keine Posen"
      onRename={async (index, name) => {
        const result = await renamePose(db, poses[index]!, name);
        if (result === 'known') return `„${name}“ gibt es schon`;
        if (result === 'missing') return null;
        return async () => restorePoseRename(db, result);
      }}
      onRemove={async (name) => {
        // Photos keep the pose, so it goes at once and "Rückgängig" puts it back at its place.
        const index = await removePose(db, name);
        if (index < 0) return null;
        return async () => ((await restorePose(db, name, index)) === 'full' ? FULL : null);
      }}
      onAdd={async (name) => {
        // `addPose` keeps a pose that is offered already; the dialog says so under the field.
        if (hasPose(poses, name)) return `„${name}“ gibt es schon`;
        return (await addPose(db, name)) === null ? FULL : null;
      }}
    />
  );
}
