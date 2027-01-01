import { afterEach, describe, expect, it, vi } from 'vitest';
import { canShow, clipFor, loadCatalog, matches, resetCatalog, searchWords } from '@/lib/exerciseCatalog';
import { germanWords, MISTAKES, MUSCLES } from '@/lib/exerciseWords';

const entry = {
  id: 'barbell-squat',
  name: 'Barbell Squat',
  muscles: [{ name: 'Quads', share: 1 }],
  mistakes: [],
};

afterEach(() => {
  resetCatalog();
  vi.unstubAllGlobals();
});

describe('exercise catalog', () => {
  it('loads once from the versioned folder and adds the search words', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify([entry])));
    vi.stubGlobal('fetch', fetch);
    const [a, b] = await Promise.all([loadCatalog(), loadCatalog()]);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/exercise-3d/81c9cb3/catalog.json');
    expect(a).toBe(b);
    expect(matches(a![0]!.words, 'squat quadrizeps')).toBe(true);
    expect(matches(a![0]!.words, 'bizeps')).toBe(false);
  });

  it('gives null without files and asks again the next time', async () => {
    const fetch = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response(JSON.stringify([entry])));
    vi.stubGlobal('fetch', fetch);
    expect(await loadCatalog()).toBeNull();
    expect(await loadCatalog()).toBeNull();
    expect(await loadCatalog()).toHaveLength(1);
  });

  it('knows that jsdom has no WebGL', () => {
    expect(canShow()).toBe(false);
  });

  it('has German words for muscles, mistakes and names', () => {
    expect(MUSCLES.Quads).toBe('Quadrizeps');
    expect(MISTAKES.get('Arms stop short')).toBe('Arme bleiben zu früh stehen');
    expect(germanWords('Barbell Squat')).not.toBe('');
    expect(searchWords('Barbell Squat', ['Quads'])).toContain('quadrizeps');
  });
});

describe('the clip of an exercise', () => {
  const of = (id: string, name: string) => ({
    ...{ id, name, muscles: [], mistakes: [] },
    words: searchWords(name),
  });
  const catalog = [
    of('dumbbell-incline-bench-press', 'Dumbbell Incline Bench Press'),
    of('dumbbell-bench-press', 'Dumbbell Bench Press'),
    of('barbell-row', 'Barbell Row'),
  ];

  it('is the chosen one, and none where none was chosen on purpose', () => {
    expect(clipFor('Rudern', 'barbell-row', catalog)).toBe('barbell-row');
    expect(clipFor('Barbell Row', '', catalog)).toBeNull();
  });

  it('is guessed by the name: the collection name, or German words, the shortest match first', () => {
    expect(clipFor('barbell row', null, catalog)).toBe('barbell-row');
    expect(clipFor('Kurzhantel-Bankdrücken', null, catalog)).toBe('dumbbell-bench-press');
    expect(clipFor('Langhantel-Rudern (schwer)', null, catalog)).toBe('barbell-row');
    expect(clipFor('Purzelbaum', null, catalog)).toBeNull();
    expect(clipFor('Rudern', null, null)).toBeNull();
  });
});
