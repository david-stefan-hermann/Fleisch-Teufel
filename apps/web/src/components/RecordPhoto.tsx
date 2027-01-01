import { useRef, useState } from 'react';
import { ActionTile } from '@/components/ActionTile';
import { FileInput } from '@/components/FileInput';
import { IconCamera, IconClose, IconLibrary, IconPhotoAdd } from '@/components/icons';
import { MealPhoto } from '@/components/MealPhoto';
import { Section } from '@/components/Page';
import { Spinner } from '@/components/Spinner';
import { Button } from '@/components/ui/button';
import { useHasCamera } from '@/hooks/useHasCamera';
import { notify } from '@/lib/notify';

/** A photo picked in the editor and not saved yet (bytes from `kv`, never a Blob in a record). */
export interface PendingPhoto {
  bytes: ArrayBuffer;
  type: string;
  /** Stable identity of the bytes (draft key and time), for `useObjectUrl`. */
  key: string;
}

/**
 * The photo card of an editor of a saved thing (saved meal, saved training; D7): the photo 4:3 with
 * "Ändern" and the X on it, or the two tiles "Foto aufnehmen" and "Aus Mediathek". Editors take it
 * through `DraftPhoto`, which owns the draft: `onPick` compresses and stores the chosen file (its buttons show `busy` meanwhile; a failure is
 * the error toast), `onRemove` drops it. `pending` is a picked photo, `photoId` the saved one.
 */
export function RecordPhoto({
  name,
  photoId,
  pending,
  busy: coming = false,
  onPick,
  onRemove,
}: {
  /** The record's name, for the picture's alt text ("Foto von …"). */
  name: string;
  photoId: string | null;
  pending: PendingPhoto | null;
  /** A pick runs that this card did not start (its page was left and opened again). */
  busy?: boolean;
  onPick: (file: File) => Promise<void>;
  onRemove: () => void | Promise<void>;
}) {
  const hasCamera = useHasCamera();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const busy = picking || coming;

  async function pick(file: File | undefined) {
    if (!file) return;
    setPicking(true);
    try {
      await onPick(file);
    } catch {
      notify.error('Das Bild konnte nicht gelesen werden. Versuche ein anderes Foto');
    } finally {
      setPicking(false);
    }
  }

  const input = (ref: typeof camera, capture: boolean) => (
    <FileInput
      ref={ref}
      accept="image/*"
      capture={capture ? 'environment' : undefined}
      disabled={busy}
      onFiles={([file]) => void pick(file)}
    />
  );
  const alt = `Foto von ${name}`;

  return (
    <Section>
      {input(camera, true)}
      {input(gallery, false)}
      {pending || photoId ? (
        <div className="relative">
          {pending ? (
            <MealPhoto
              blob={new Blob([pending.bytes], { type: pending.type })}
              blobKey={pending.key}
              alt={alt}
              className="aspect-[4/3] w-full"
            />
          ) : (
            <MealPhoto photoId={photoId} alt={alt} className="aspect-[4/3] w-full" />
          )}
          <div className="absolute right-2 bottom-2 flex gap-2">
            <Button
              variant="on-photo"
              size="sm"
              busy={busy}
              onClick={() => gallery.current?.click()}
              aria-label="Foto ändern"
            >
              {!busy && <IconPhotoAdd aria-hidden />} Ändern
            </Button>
            <Button
              variant="on-photo"
              size="icon-sm"
              disabled={busy}
              aria-label="Foto entfernen"
              onClick={() => void onRemove()}
            >
              <IconClose aria-hidden />
            </Button>
          </div>
        </div>
      ) : (
        <div className={hasCamera ? 'grid grid-cols-2 gap-3 p-4' : 'grid p-4'}>
          {hasCamera && (
            <ActionTile
              icon={busy ? <Spinner /> : <IconCamera aria-hidden />}
              label="Foto aufnehmen"
              disabled={busy}
              onClick={() => camera.current?.click()}
            />
          )}
          <ActionTile
            icon={busy ? <Spinner /> : <IconLibrary aria-hidden />}
            label="Aus Mediathek"
            orientation={hasCamera ? 'vertical' : 'horizontal'}
            disabled={busy}
            onClick={() => gallery.current?.click()}
          />
        </div>
      )}
    </Section>
  );
}
