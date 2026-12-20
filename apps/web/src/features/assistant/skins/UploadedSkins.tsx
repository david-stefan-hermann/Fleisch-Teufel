/** The uploaded figures on the appearance page: choose, delete, add ("Eigene Figur"). */
import type { SkinInfo } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ChoiceTile } from '@/components/ChoiceTiles';
import { useEffect, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { AssistantSkin } from '@/db/dexie';
import { errorMessage } from '@/lib/api';
import { setAssistantSkin, useAppearance } from '@/lib/appearance';
import { SkinPackError } from './pack';
import { STANDARD_SKIN } from './SkinFace';
import { AddSkinPicture, AssistantAppearance, SkinPreview, type SkinUploads } from './SkinPicker';
import { deleteSkin, dropRemovedSkins, listServerSkins, loadSkin, uploadSkin } from './uploads';
import { skinView, useSkinUrls } from './useSkin';

const message = (e: unknown) => (e instanceof SkinPackError ? e.message : errorMessage(e));

/** The uploaded figures as tiles of `AssistantAppearance`: choose, delete, add ("Eigene Figur"). */
export function useUploadedSkins(): SkinUploads {
  const db = useDb();
  const { assistantSkin } = useAppearance();
  const local = useLiveQuery(() => db.assistantSkins.orderBy('id').toArray(), [db]);
  const [server, setServer] = useState<SkinInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The pack the page is loading by itself (one after the other).
  const [fetching, setFetching] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    let live = true;
    listServerSkins()
      .then(
        async (list) => {
          await dropRemovedSkins(db, list);
          if (!live) return;
          setServer(list);
          // Packs this device has no copy of are loaded now, so their tiles show their pictures.
          const have = new Set((await db.assistantSkins.toCollection().primaryKeys()).map(String));
          for (const info of list) {
            if (!live) return;
            if (have.has(info.id)) continue;
            setFetching(info.id);
            // A pack that fails stays a plain tile; a tap loads it again and says why.
            await loadSkin(db, info).catch(() => undefined);
          }
          if (live) setFetching(null);
        },
        () => {
          // Offline: the copies on this device.
        },
      )
      // A failed read of the local copies: the tiles stay as they are.
      .catch(() => {
        if (live) setFetching(null);
      });
    return () => {
      live = false;
    };
  }, [db]);

  const mine = new Map((local ?? []).map((s) => [s.id, s]));
  const remoteOnly = (server ?? []).filter((s) => !mine.has(s.id));

  const choose = async (info: SkinInfo) => {
    setBusy(info.id);
    try {
      await loadSkin(db, info);
      setAssistantSkin(info.id);
    } catch (e) {
      notify.error(message(e));
    } finally {
      setBusy(null);
    }
  };

  const options: ChoiceTile<string>[] = [
    ...(local ?? []).map((s) => ({
      value: s.id,
      label: s.name,
      picture: <LocalSkinPicture skin={s} />,
      onRemove: () => setRemoving({ id: s.id, name: s.name }),
      removeLabel: `${s.name} löschen`,
    })),
    ...remoteOnly.map((s) => ({
      value: s.id,
      label: s.name,
      picture: <SkinPreview skin={{ ...STANDARD_SKIN, name: s.name }} />,
      busy: busy === s.id || fetching === s.id,
    })),
  ];

  return {
    options,
    choose: (id) => {
      if (mine.has(id)) return setAssistantSkin(id);
      const info = remoteOnly.find((s) => s.id === id);
      if (info) void choose(info);
    },
    add: {
      label: 'Eigene Figur',
      picture: <AddSkinPicture />,
      accept: '.zip,application/zip',
      busy: busy !== null,
      onFile: (file) => {
        setBusy('upload');
        void uploadSkin(db, file)
          .then((s) => {
            setAssistantSkin(s.id);
            notify.success(`„${s.name}“ gespeichert`);
          })
          .catch((e) => notify.error(message(e)))
          .finally(() => setBusy(null));
      },
    },
    dialog: (
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`„${removing?.name ?? ''}“ löschen?`}
        description="Die Figur verschwindet von allen Geräten."
        confirmLabel="Löschen"
        destructive
        onConfirm={async () => {
          if (!removing) return;
          try {
            await deleteSkin(db, removing.id);
            if (assistantSkin === removing.id) setAssistantSkin('standard');
          } catch (e) {
            notify.error(message(e));
          }
        }}
      />
    ),
  };
}

/** The section "Assistent" of the appearance page with the uploaded figures among the tiles. */
export function AssistantAppearanceSection() {
  return <AssistantAppearance uploads={useUploadedSkins()} />;
}

/** The picture of a figure this device has a copy of. */
function LocalSkinPicture({ skin }: { skin: AssistantSkin }) {
  const urls = useSkinUrls(skin);
  const view = urls
    ? skinView(skin.id, skin.manifest, urls, { width: skin.width, grid: 1 })
    : { ...STANDARD_SKIN, name: skin.name };
  return <SkinPreview skin={view} />;
}
