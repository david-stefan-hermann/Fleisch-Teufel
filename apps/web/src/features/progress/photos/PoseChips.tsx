import { MAX_POSES, offeredPoses, samePose, type ProgressPhoto } from '@ft/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { NameDialog } from '@/components/NameDialog';
import { dashedAddClass } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { addPose, setPhotoPose } from '@/db/progressPhotos';
import { useSubmitting } from '@/hooks/useSubmitting';
import { cn } from '@/lib/utils';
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
    <div className="flex flex-wrap gap-2" role="group" aria-label="Pose">
      {poses.map((pose) => {
        const active = photo.pose !== null && samePose(photo.pose, pose);
        return (
          <Button
            key={pose}
            type="button"
            size="sm"
            variant={active ? 'default' : 'secondary'}
            className="h-8 rounded-full"
            aria-pressed={active}
            disabled={busy}
            onClick={() => void run(() => setPhotoPose(db, photo.id, active ? null : pose))}
          >
            {pose}
          </Button>
        );
      })}
      <button
        type="button"
        className={cn(dashedAddClass, 'h-8 w-auto rounded-full px-3')}
        onClick={() => setAdding(true)}
      >
        <Plus className="size-3.5" aria-hidden />
        Pose
      </button>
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
            toast.error(`Höchstens ${MAX_POSES} Posen.`);
            return;
          }
          await setPhotoPose(db, photo.id, pose);
        }}
      />
    </div>
  );
}
