/** The 3D picture of an exercise: loads the player only when there is something to show, and fails quietly. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Exercise3D } from '@/components/desktop/Exercise3D';
import type { CatalogEntry } from '@/lib/exerciseCatalog';

const env = vi.hoisted(() => ({
  imported: 0,
  made: 0,
  disposed: 0,
  webgl: true,
  load: vi.fn(async () => true),
}));

vi.mock('@/vendor/exercise-player/index', () => {
  env.imported++;
  return {
    ExercisePlayer: class {
      speed = 1;
      constructor() {
        if (!env.webgl) throw new Error('Error creating WebGL context');
        env.made++;
      }
      load = env.load;
      play() {}
      pause() {}
      select() {}
      compare() {}
      setColors() {}
      dispose() {
        env.disposed++;
      }
    },
  };
});

const entry: CatalogEntry = {
  id: 'barbell-squat',
  name: 'Barbell Squat',
  muscles: [{ name: 'Quads', share: 1 }],
  mistakes: [{ id: 'knees', region: 'knees', label: 'Knees cave in' }],
  words: '',
};

const box = () => document.querySelector('[data-3d]')!;
const busy = () => document.querySelector('[data-slot="spinner"]');

beforeEach(() => {
  env.webgl = true;
  env.made = env.disposed = 0;
  env.load.mockReset().mockResolvedValue(true);
  window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe('Exercise3D', () => {
  // First: the module mock counts the first import only.
  it('without a clip keeps its place and never loads the player', async () => {
    render(<Exercise3D clip={null} entry={undefined} />);
    await new Promise((r) => setTimeout(r, 200));
    expect(env.imported).toBe(0);
    expect(busy()).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows the clip with its muscles and mistakes in German, and cleans up on close', async () => {
    const view = render(<Exercise3D clip={entry.id} entry={entry} />);
    await waitFor(() => expect(box().getAttribute('data-3d-shown')).toBe('barbell-squat-male'));
    expect(env.load).toHaveBeenCalledWith('barbell-squat', 'male', [1]);
    expect(screen.getByRole('img', { name: 'Übung in 3D' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Quadrizeps' })).toBeTruthy();
    view.unmount();
    expect(env.disposed).toBe(1);
    expect(document.querySelector('canvas')).toBeNull();
  });

  it.each([
    ['without the files', () => env.load.mockRejectedValue(new Error('404'))],
    ['without WebGL', () => (env.webgl = false)],
  ])('%s stays a quiet empty place', async (_, arrange) => {
    arrange();
    render(<Exercise3D clip={entry.id} entry={entry} />);
    await waitFor(() => expect(box().getAttribute('data-3d-broken')).toBe(''));
    expect(busy()).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
