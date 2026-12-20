import { RecordPhoto } from '@/components/RecordPhoto';
import { compressImage, IMAGE_PRESETS } from '@/features/ai/image';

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
 * picked photo through `store(null)` and the draft says `remove` for a saved photo, else `keep`.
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
  /** The draft's identity (`mealDraft:<id>`), keys a picked photo's bytes for `useObjectUrl`. */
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
  const picked = state === 'pending' && pending ? pending : null;
  return (
    <RecordPhoto
      name={name}
      photoId={state === 'keep' ? savedPhotoId : null}
      pending={picked && { bytes: picked.bytes, type: picked.type, key: `${draftKey}:${picked.at}` }}
      onPick={async (file) => {
        const blob = await compressImage(file, IMAGE_PRESETS.mealPhoto);
        await store({ bytes: await blob.arrayBuffer(), type: blob.type || 'image/jpeg', at: Date.now() });
        onChange('pending');
      }}
      onRemove={async () => {
        await store(null);
        onChange(savedPhotoId ? 'remove' : 'keep');
      }}
    />
  );
}
