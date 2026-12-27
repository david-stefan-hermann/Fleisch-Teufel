import { useEffect, useRef } from 'react';
import { useDb } from '@/app/session';
import { RecordPhoto } from '@/components/RecordPhoto';
import { compressImage, IMAGE_PRESETS } from '@/features/ai/image';
import { usePhotoUndo } from '@/hooks/usePhotoUndo';

/** What the draft says about its photo: the saved one stays, it goes on saving, or a picked one waits. */
export type DraftPhotoState = 'keep' | 'remove' | 'pending';

/** A picked photo waiting in the draft's store (`kv`): bytes plus type, never a Blob. */
export interface DraftPhotoBytes {
  bytes: ArrayBuffer;
  type: string;
  /** When it was picked: with `draftKey` the identity of the bytes. */
  at: number;
}

/**
 * The photo card of the editor of a saved thing (saved meal, saved training), the one both editors
 * take: `RecordPhoto` (the photo with "Ändern" and the X, or the tiles) wired to the draft. A pick is
 * compressed (`IMAGE_PRESETS.mealPhoto`), handed to `store` and the draft says `pending`; the X drops a
 * picked photo through `store(null)` and the draft says `remove` for a saved photo, else `keep`; its toast
 * (`usePhotoUndo`) puts the photo back as it was, until another one is picked or the draft is gone.
 * Saving the record stores the bytes; this card never writes a record.
 */
export function DraftPhoto({
  name,
  draftKey,
  savedPhotoId,
  state,
  pending,
  store,
  onChange,
}: {
  /** The record's name, for the picture's alt text ("Foto von …"). */
  name: string;
  /** The draft's key in `kv` (`mealDraft:<id>`), also keys a picked photo's bytes for `useObjectUrl`. */
  draftKey: string;
  /** The saved record's photo. */
  savedPhotoId: string | null;
  state: DraftPhotoState;
  /** The picked photo from the draft's store, if any. */
  pending: DraftPhotoBytes | null;
  /** Writes a picked photo, or null to drop it, into the draft's store. */
  store: (photo: DraftPhotoBytes | null) => Promise<void>;
  /** Patches the draft's photo state (only that field, never a copy of the draft). */
  onChange: (state: DraftPhotoState) => void;
}) {
  const db = useDb();
  const undo = usePhotoUndo();
  const picked = state === 'pending' && pending ? pending : null;
  // The writers of the newest render, for an undo that comes after further edits.
  const latest = useRef({ store, onChange });
  useEffect(() => {
    latest.current = { store, onChange };
  });
  return (
    <RecordPhoto
      name={name}
      photoId={state === 'keep' ? savedPhotoId : null}
      pending={picked && { bytes: picked.bytes, type: picked.type, key: `${draftKey}:${picked.at}` }}
      onPick={async (file) => {
        const blob = await compressImage(file, IMAGE_PRESETS.mealPhoto);
        await store({ bytes: await blob.arrayBuffer(), type: blob.type || 'image/jpeg', at: Date.now() });
        onChange('pending');
        // Another photo took the place of a removed one.
        undo.dismiss();
      }}
      onRemove={async () => {
        await store(null);
        onChange(savedPhotoId ? 'remove' : 'keep');
        const drafted = db.kv.get(draftKey);
        undo.removed(async () => {
          // Saved or discarded meanwhile, the page about to leave: the draft is not begun again.
          if ((await drafted) && !(await db.kv.get(draftKey))) return;
          if (picked) await latest.current.store(picked);
          latest.current.onChange(picked ? 'pending' : 'keep');
        });
      }}
    />
  );
}
