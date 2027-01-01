import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { DAY_START_HOUR } from './days';

export interface SeedPhoto {
  /** Days before today. */
  ago: number;
  pose: string | null;
  /** `HH:mm`. */
  time?: string;
}

/**
 * A history as another device would leave it on the server: `days` days of weigh-ins (slowly losing) and two
 * quick entries a day, a kcal goal, and progress photos whose images are uploaded first (as the phone does);
 * this device then loads them by the sync and their thumbnails from the server. `images` are JPEG files used
 * in turn for the photos (thumbnail and big image alike).
 */
export async function seedHistory(
  page: Page,
  { days, photos, images }: { days: number; photos: SeedPhoto[]; images: string[] },
) {
  const files = images.map((f) => [...readFileSync(f)]);
  await page.evaluate(
    async ({ days, photos, files, start }) => {
      const pad = (n: number) => String(n).padStart(2, '0');
      const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const dayAgo = (n: number) => {
        const d = new Date();
        // Before the day start it is still yesterday for the app (`appDay`).
        if (d.getHours() < start) d.setDate(d.getDate() - 1);
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() - n);
        return d;
      };
      const now = Date.now();
      const records: unknown[] = [];
      for (let i = days; i >= 0; i--) {
        const d = dayAgo(i);
        const date = iso(d);
        records.push({
          table: 'weightEntries',
          data: {
            id: `w:${date}`,
            updatedAt: now,
            deleted: false,
            date,
            kg: 92 - (days - i) * 0.04 + ((i * 7) % 5) * 0.12,
          },
        });
        for (const meal of [0, 1])
          records.push({
            table: 'foodEntries',
            data: {
              id: `e2e-${date}-${meal}`,
              updatedAt: now,
              deleted: false,
              date,
              meal,
              loggedAt: d.getTime() + meal * 3_600_000,
              foodId: null,
              source: 'quick',
              name: meal ? 'Abendessen' : 'Mittagessen',
              brand: null,
              grams: null,
              portionLabel: null,
              portionGrams: null,
              quantity: 1,
              per100: null,
              nutrients: { ENERCC: 850 + ((i * 37) % 7) * 60 + meal * 100 },
              mealId: null,
              aiAnalysisId: null,
            },
          });
      }
      const first = iso(dayAgo(days));
      records.push({
        table: 'goals',
        data: {
          id: `g:${first}`,
          updatedAt: now,
          deleted: false,
          validFrom: first,
          days: Array.from({ length: 7 }, () => ({ kcal: 2050, proteinG: 170, fatG: 70, carbsG: 190 })),
          micros: {},
        },
      });
      for (const [k, p] of photos.entries()) {
        const bytes = new Uint8Array(files[k % files.length]!);
        const mediaId = `seed-full-${k}`;
        const thumbId = `seed-thumb-${k}`;
        for (const id of [mediaId, thumbId]) {
          const r = await fetch(`/api/progress-media/${id}`, {
            method: 'PUT',
            headers: { 'content-type': 'image/jpeg' },
            body: bytes,
          });
          if (!r.ok) throw new Error(`media ${r.status}`);
        }
        const date = iso(dayAgo(p.ago));
        records.push({
          table: 'progressPhotos',
          data: {
            id: `seed-photo-${k}`,
            updatedAt: now,
            deleted: false,
            takenAt: `${date}T${p.time ?? '07:30'}`,
            date,
            takenAtSource: 'exif',
            pose: p.pose,
            mediaId,
            thumbId,
            width: 900,
            height: 1200,
            bytes: bytes.length,
            purgedAt: null,
          },
        });
      }
      // The server takes at most 500 records per push.
      for (let k = 0; k < records.length; k += 400) {
        const r = await fetch('/api/sync/push', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ records: records.slice(k, k + 400) }),
        });
        if (!r.ok) throw new Error(`push ${r.status}`);
      }
    },
    { days, photos, files, start: DAY_START_HOUR },
  );
}
