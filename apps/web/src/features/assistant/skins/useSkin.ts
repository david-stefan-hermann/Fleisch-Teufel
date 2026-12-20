/** The figure the button wears on this device (Mehr → Aussehen): standard, built in or uploaded. */
import type { SkinManifest } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import type { AssistantSkin } from '@/db/dexie';
import { useAppearance } from '@/lib/appearance';
import { BUILTIN_SKINS, type BuiltinSkin } from './builtin';
import { pixelBox, STANDARD_SKIN, type SkinView } from './SkinFace';

const dpr = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

/** The view of a pack: its manifest, picture URLs and, for pixel art, the place of the picture. */
export function skinView(
  id: string,
  manifest: SkinManifest,
  urls: Record<string, string>,
  pixel: { width: number; grid: number } | null,
  ratio = dpr(),
): SkinView {
  return {
    id,
    name: manifest.name,
    style: manifest.style,
    kind: 'pictures',
    manifest,
    urls,
    pixel: manifest.pixelArt && pixel ? pixelBox(pixel.width, pixel.grid, ratio) : null,
  };
}

/** `scale`: the button's size factor (pixel art then stays on whole device pixels). */
export function builtinView(b: BuiltinSkin, scale = 1): SkinView {
  return skinView(b.id, b.manifest, b.urls, b.grid ? { width: 256, grid: b.grid } : null, dpr() * scale);
}

/** The object URLs of the packs on screen, by pack id, with the number of components showing them. */
type HeldUrls = { urls: Record<string, string>; users: number; drop?: ReturnType<typeof setTimeout> };
const heldUrls = new Map<string, HeldUrls>();
const urlListeners = new Set<() => void>();
/** A pack nobody shows any more keeps its URLs this long (StrictMode remounts, a live query's new record). */
export const SKIN_URL_GRACE_MS = 1000;

function subscribeUrls(listener: () => void) {
  urlListeners.add(listener);
  return () => void urlListeners.delete(listener);
}

function acquireUrls(skin: AssistantSkin) {
  let held = heldUrls.get(skin.id);
  if (!held) {
    const urls: Record<string, string> = {};
    for (const [key, file] of Object.entries(skin.manifest.images)) {
      const img = skin.images[file];
      if (img) urls[key] = URL.createObjectURL(new Blob([img.bytes], { type: img.type }));
    }
    held = { urls, users: 0 };
    heldUrls.set(skin.id, held);
    urlListeners.forEach((l) => l());
  }
  clearTimeout(held.drop);
  held.drop = undefined;
  held.users += 1;
}

function releaseUrls(id: string) {
  const held = heldUrls.get(id);
  if (!held) return;
  held.users -= 1;
  if (held.users > 0) return;
  held.drop = setTimeout(() => {
    heldUrls.delete(id);
    Object.values(held.urls).forEach((u) => URL.revokeObjectURL(u));
    urlListeners.forEach((l) => l());
  }, SKIN_URL_GRACE_MS);
}

/**
 * Object URLs of an uploaded pack's pictures (key → URL). They are made once per pack id (the pack
 * never changes under its id: a new upload gets a new id), shared by every component that shows the
 * pack, and revoked `SKIN_URL_GRACE_MS` after the last one stopped showing it, so StrictMode's
 * mount/unmount/mount cycle and a re-read record never leave a revoked URL behind.
 */
export function useSkinUrls(skin: AssistantSkin | undefined): Record<string, string> | null {
  const id = skin?.id;
  const urls = useSyncExternalStore(
    subscribeUrls,
    () => (id === undefined ? null : (heldUrls.get(id)?.urls ?? null)),
    () => null,
  );
  useEffect(() => {
    if (!skin) return;
    acquireUrls(skin);
    return () => releaseUrls(skin.id);
  }, [skin]);
  return urls;
}

/** The chosen figure for a button drawn `scale` times its size. */
export function useSkin(scale = 1): SkinView {
  const db = useDb();
  const { assistantSkin } = useAppearance();
  const builtin = BUILTIN_SKINS.find((b) => b.id === assistantSkin);
  const uploaded = useLiveQuery(
    () => (assistantSkin === 'standard' || builtin ? undefined : db.assistantSkins.get(assistantSkin)),
    [db, assistantSkin, builtin],
  );
  const urls = useSkinUrls(uploaded);
  if (builtin) return builtinView(builtin, scale);
  if (uploaded && urls)
    return skinView(uploaded.id, uploaded.manifest, urls, { width: uploaded.width, grid: 1 }, dpr() * scale);
  return STANDARD_SKIN;
}
