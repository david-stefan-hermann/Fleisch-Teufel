// @vitest-environment node
/**
 * WebKit up to iOS 26 refuses a unique cursor over a range without records (WebKit bug 319640).
 * fake-indexeddb follows the specification, so the refusal is put in here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { uuidv7, type FoodEntry } from '@ft/shared';
import { liveQuery } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '../src/db/dexie';
import { openPastDays } from '../src/db/notes';
import { dropPurgedMedia } from '../src/db/progressMedia';

const undo: (() => void)[] = [];
beforeEach(() => {
  for (const name of ['openCursor', 'openKeyCursor'] as const) {
    const before = IDBIndex.prototype[name] as (...a: unknown[]) => IDBRequest;
    const put = (f: unknown) => ((IDBIndex.prototype as unknown as Record<string, unknown>)[name] = f);
    put(function (this: IDBIndex, ...a: unknown[]) {
      const request = before.apply(this, a);
      if (!String(a[1]).endsWith('unique')) return request;
      let opened = false;
      let handler: ((e: Event) => void) | null = null;
      // Dexie puts another handler in place once the cursor is open.
      Object.defineProperty(request, 'onsuccess', { set: (h: typeof handler) => void (handler = h) });
      request.addEventListener('success', (e) => {
        if (opened || request.result) {
          opened = true;
          handler?.call(request, e);
        } else {
          const error = new DOMException('Unable to open cursor', 'UnknownError');
          const failed = { target: { error }, preventDefault() {}, stopPropagation() {} };
          request.onerror?.(failed as unknown as Event);
        }
      });
      return request;
    });
    undo.push(() => put(before));
  }
});
afterEach(() => undo.splice(0).forEach((u) => u()));

const db = () => new UserDb(`unique-${uuidv7()}`);
const entry = (date: string) => ({ id: uuidv7(), date, deleted: false }) as FoodEntry;

describe('distinct keys on WebKit up to iOS 26', () => {
  it('the refusal is in place', async () => {
    await expect(db().foodEntries.orderBy('date').uniqueKeys()).rejects.toThrow('Unable to open cursor');
  });

  it('openPastDays: no entries at all, none before the day, several on one day', async () => {
    const d = db();
    expect(await openPastDays(d, '2026-11-03')).toEqual([]);
    await d.foodEntries.bulkAdd([entry('2026-11-03'), entry('2026-11-04')]);
    expect(await openPastDays(d, '2026-11-03')).toEqual([]);
    await d.foodEntries.bulkAdd([entry('2026-11-01'), entry('2026-11-01'), entry('2026-10-30')]);
    expect(await openPastDays(d, '2026-11-03')).toEqual(['2026-10-30', '2026-11-01']);
  });

  it('openPastDays stays live from an empty range on', async () => {
    const d = db();
    const seen: string[][] = [];
    const sub = liveQuery(() => openPastDays(d, '2026-11-03')).subscribe((days) => void seen.push(days));
    await vi.waitFor(() => expect(seen).toEqual([[]]));
    await d.foodEntries.add(entry('2026-11-01'));
    await vi.waitFor(() => expect(seen.at(-1)).toEqual(['2026-11-01']));
    sub.unsubscribe();
  });

  it('dropPurgedMedia: nothing on the device, then a medium of an unknown photo', async () => {
    const d = db();
    expect(await dropPurgedMedia(d)).toBe(0);
    await d.progressMedia.add({
      id: 'm',
      photoId: 'p',
      role: 'thumb',
      type: 'image/jpeg',
      uploaded: 1,
      createdAt: 1,
    });
    expect(await dropPurgedMedia(d)).toBe(1);
  });

  it('nothing but the helper asks Dexie for unique keys', () => {
    const src = join(import.meta.dirname, '../src');
    const users = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
      (f) => /\.tsx?$/.test(f) && /\.(uniqueKeys|eachUniqueKey)\(/.test(readFileSync(join(src, f), 'utf8')),
    );
    expect(users).toEqual([join('db', 'uniqueKeys.ts')]);
  });
});
