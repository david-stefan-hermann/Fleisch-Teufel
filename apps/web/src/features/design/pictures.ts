import { useEffect, useState } from 'react';
import type { StripPhoto } from '@/components/PhotoStrip';

const PICTURES = [
  { key: 'p1', color: '#c2410c', size: [600, 800] },
  { key: 'p2', color: '#15803d', size: [800, 600] },
  { key: 'p3', color: '#1d4ed8', size: [600, 600] },
  { key: 'p4', color: '#a16207', size: [600, 800] },
] as const;

/** Plain pictures with a number, drawn on the device: the gallery has no photos of its own. */
export function usePictures(): (key: string) => StripPhoto {
  const [blobs, setBlobs] = useState<ReadonlyMap<string, Blob>>(() => new Map());
  useEffect(() => {
    let alive = true;
    void Promise.all(
      PICTURES.map(async ({ key, color, size: [w, h] }) => {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [w, h];
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'white';
        ctx.font = 'bold 320px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(key.slice(1), w / 2, h / 2);
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg'));
        return [key, blob!] as const;
      }),
    ).then((made) => alive && setBlobs(new Map(made)));
    return () => {
      alive = false;
    };
  }, []);
  return (key) => ({ key, blob: blobs.get(key) ?? null });
}
