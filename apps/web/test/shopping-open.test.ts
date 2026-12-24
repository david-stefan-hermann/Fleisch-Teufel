/** While a shopping list is open, and the next start of the app after it. */
import { uuidv7 } from '@ft/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import {
  addShoppingEntries,
  deleteShoppingLists,
  isShoppingUnfinished,
  renameShoppingList,
  setShoppingDone,
  startNewShoppingList,
  writeShoppingDraftText,
} from '@/db/shopping';
import { forgetOpenList, listToResume, markOpenList, RESUME_MS } from '@/lib/resumeList';
import { Awake, AWAKE_MS } from '@/lib/wakeLock';

describe('a start of the app', () => {
  const start = (address: string, { standalone = true, after = 0 } = {}) =>
    listToResume(new URL(address, 'https://app.test'), standalone, Date.now() + after);
  beforeEach(() => markOpenList('L'));
  afterEach(() => localStorage.clear());

  it('leads back into the list that was open, for an hour', () => {
    expect(start('/', { after: RESUME_MS - 1000 })).toBe('L');
    expect(start('/', { after: RESUME_MS + 1000 })).toBeNull();
    markOpenList('L');
    forgetOpenList();
    expect(start('/')).toBeNull();
  });

  it('only when the installed app starts at its own address; another way in ends it', () => {
    expect(start('/', { standalone: false })).toBeNull();
    markOpenList('L');
    // Loaded anew where it is: the list marks itself again.
    expect(start('/shopping/L')).toBeNull();
    expect(start('/')).toBe('L');
    expect(start('/?reminder=1')).toBeNull();
    expect(start('/')).toBeNull();
    localStorage.setItem('ft.shopping.open', 'broken');
    expect(start('/')).toBeNull();
  });

  it('finds something to do on the list, or shows the diary', async () => {
    const db = new UserDb(`open-${uuidv7()}`);
    const list = await startNewShoppingList(db);
    expect(await isShoppingUnfinished(db, list)).toBe(false);
    await writeShoppingDraftText(db, list, 'Mil');
    expect(await isShoppingUnfinished(db, list)).toBe(true);
    await writeShoppingDraftText(db, list, '');
    await renameShoppingList(db, list, 'Markt');
    const { ids } = await addShoppingEntries(db, list, 'Milch');
    expect(await isShoppingUnfinished(db, list)).toBe(true);
    await setShoppingDone(db, ids, true);
    expect(await isShoppingUnfinished(db, list)).toBe(false);
    await setShoppingDone(db, ids, false);
    await deleteShoppingLists(db, [list]);
    expect(await isShoppingUnfinished(db, list)).toBe(false);
    expect(await isShoppingUnfinished(db, 'unknown')).toBe(false);
  });
});

describe('the screen', () => {
  const locks: (EventTarget & { release: ReturnType<typeof vi.fn> })[] = [];
  const request = vi.fn(() => {
    const lock = Object.assign(new EventTarget(), {
      release: vi.fn(() => {
        lock.dispatchEvent(new Event('release'));
        return Promise.resolve();
      }),
    });
    locks.push(lock);
    return Promise.resolve(lock);
  });
  beforeEach(() => {
    vi.useFakeTimers();
    locks.length = 0;
    request.mockClear();
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'wakeLock');
  });

  it('stays on for three minutes after the last renewal, with one lock', async () => {
    const awake = new Awake();
    awake.renew();
    await vi.advanceTimersByTimeAsync(AWAKE_MS - 1000);
    awake.renew();
    await vi.advanceTimersByTimeAsync(AWAKE_MS - 1000);
    expect(request).toHaveBeenCalledTimes(1);
    expect(locks[0]!.release).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(locks[0]!.release).toHaveBeenCalledTimes(1);
    awake.renew();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('is asked for again when the system took the lock away, and let go when the page was left meanwhile', async () => {
    const awake = new Awake();
    awake.renew();
    await vi.advanceTimersByTimeAsync(0);
    locks[0]!.dispatchEvent(new Event('release'));
    awake.renew();
    awake.release();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    expect(locks[1]!.release).toHaveBeenCalledTimes(1);
  });

  it('a refusal, or no such thing at all, does nothing', async () => {
    request.mockRejectedValueOnce(new Error('low battery'));
    const awake = new Awake();
    awake.renew();
    await vi.advanceTimersByTimeAsync(0);
    awake.renew();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    Reflect.deleteProperty(navigator, 'wakeLock');
    new Awake().renew();
  });
});
