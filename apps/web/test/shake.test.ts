import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHAKE_FORCE, shakeDetector } from '@/lib/shake';
import { UndoHistory } from '@/lib/undoHistory';

/** Shaking: what counts as one, when the system is asked for motion, and the history a shake takes back from. */

const HARD = SHAKE_FORCE + 6;
/** Feeds motions 60 ms apart and counts the shakes. */
const shakes = (xs: readonly number[], step = 60) => {
  const isShake = shakeDetector();
  return xs.filter((x, i) => isShake(i * step, x, 1, 0)).length;
};

describe('shakeDetector', () => {
  it('back and forth a few times, hard, is one shake, however long it goes on', () => {
    expect(shakes([HARD, -HARD, HARD, -HARD])).toBe(1);
    expect(shakes([HARD, 0, -HARD, 0, HARD, 0, -HARD, 0, HARD, -HARD, HARD, -HARD])).toBe(1);
  });

  it('walking, one knock and slow turns are none', () => {
    expect(shakes(Array.from({ length: 100 }, (_, i) => (i % 2 ? 8 : -8)))).toBe(0);
    expect(shakes([0, HARD * 2, HARD, 0, 0])).toBe(0);
    expect(shakes([HARD, -HARD, 0, 0, 0])).toBe(0);
    expect(shakes([HARD, -HARD, HARD, -HARD], 700)).toBe(0);
  });

  it('after a rest the next one counts', () => {
    const once = [HARD, -HARD, HARD, -HARD];
    expect(shakes([...once, ...Array<number>(30).fill(0), ...once])).toBe(2);
  });
});

describe('asking for motion', () => {
  const ask = vi.fn<() => Promise<'granted' | 'denied'>>();
  const load = async () => {
    vi.resetModules();
    return import('@/lib/shakeOffer');
  };
  beforeEach(() => {
    localStorage.clear();
    ask.mockReset().mockResolvedValue('granted');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone');
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('DeviceMotionEvent', Object.assign(class extends Event {}, { requestPermission: ask }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('the app asks first, once; a yes goes on to the system inside the same tap', async () => {
    const { offerShake, shakeOffer } = await load();
    offerShake();
    expect(shakeOffer.isOpen()).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    shakeOffer.answer(true);
    expect(ask).toHaveBeenCalledOnce();
    expect(shakeOffer.isOpen()).toBe(false);
    await Promise.resolve();
    offerShake();
    expect(ask).toHaveBeenCalledOnce();
  });

  it('in the next run only the system asks, again when it was no tap', async () => {
    localStorage.setItem('ft.shake', 'on');
    const { offerShake, shakeOffer } = await load();
    ask.mockRejectedValueOnce(new Error('NotAllowedError'));
    offerShake();
    await new Promise((r) => setTimeout(r));
    offerShake();
    await new Promise((r) => setTimeout(r));
    offerShake();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(shakeOffer.isOpen()).toBe(false);
  });

  it('a no is final, to the app and to the system', async () => {
    const first = await load();
    first.offerShake();
    first.shakeOffer.answer(false);
    first.offerShake();
    expect(first.shakeOffer.isOpen()).toBe(false);
    localStorage.setItem('ft.shake', 'on');
    ask.mockResolvedValue('denied');
    const second = await load();
    second.offerShake();
    await new Promise((r) => setTimeout(r));
    expect(localStorage.getItem('ft.shake')).toBe('off');
  });

  it('over plain http, and where nobody has to be asked, nothing is asked', async () => {
    vi.stubGlobal('isSecureContext', false);
    let { offerShake, shakeOffer } = await load();
    offerShake();
    expect(shakeOffer.isOpen()).toBe(false);
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('DeviceMotionEvent', class extends Event {});
    ({ offerShake, shakeOffer } = await load());
    offerShake();
    expect(shakeOffer.isOpen()).toBe(false);
  });
});

describe('UndoHistory', () => {
  it('the newest first, each scope for itself; what fails stays, nothing runs twice', async () => {
    const history = new UndoHistory();
    const done: string[] = [];
    const add = (scope: string, label: string) =>
      history.add(scope, { label, undo: async () => void done.push(label) });
    add('a', 'eins');
    add('b', 'fremd');
    add('a', 'zwei');
    const two = history.last('a')!;
    await history.run('a', two);
    await history.run('a', two);
    await history.run('a', history.last('a')!);
    expect(done).toEqual(['zwei', 'eins']);
    expect(history.last('a')).toBeNull();
    history.add('b', { label: 'kaputt', undo: () => Promise.reject(new Error('voll')) });
    await expect(history.run('b', history.last('b')!)).rejects.toThrow('voll');
    expect(history.last('b')!.label).toBe('kaputt');
  });
});
