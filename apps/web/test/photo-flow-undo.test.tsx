import { uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { PhotoPreview } from '@/features/ai/PreviewStep';
import { usePhotoFlow } from '@/features/ai/usePhotoFlow';
import { storeAssistantHint } from '@/features/assistant/hint';

/** The X of a photo before the analysis: "Rückgängig" puts it back, with the hint when it was the last. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
const toasts = vi.hoisted(() => ({ undo: [] as { text: string; back: () => void; open: boolean }[] }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (text: string, back: () => void) => toasts.undo.push({ text, back, open: true }) - 1,
    dismiss: (id: number) => void (toasts.undo[id]!.open = false),
  }),
}));
const enqueuePhotos = vi.fn(async (..._args: unknown[]) => 7);
vi.mock('@/features/ai/queue', () => ({
  enqueueDescription: vi.fn(),
  enqueuePhotos: (...args: unknown[]) => enqueuePhotos(...args),
  leaveAnalysis: vi.fn(async () => {}),
  processQueue: vi.fn(async () => {}),
}));
vi.mock('@/features/ai/image', async (orig) => ({
  ...(await orig<typeof import('@/features/ai/image')>()),
  compressImage: async (b: Blob) => b,
}));
vi.mock('@/lib/logFlow', () => ({
  prepareFlowTarget: vi.fn(),
  rememberFlowMeal: vi.fn(),
  resolveFlowMeal: vi.fn(async () => ({ dm: undefined })),
  useReturnToDiary: () => vi.fn(async () => {}),
}));

let flow: ReturnType<typeof usePhotoFlow>;
/** The preview as `PhotoPage` mounts it: only while there is a photo. */
function Harness() {
  const f = usePhotoFlow({
    date: '2026-12-19',
    meal: 1,
    form: false,
    openReview: vi.fn(),
    closeForm: vi.fn(),
  });
  useLayoutEffect(() => {
    flow = f;
  });
  return f.shots.length > 0 ? (
    <PhotoPreview
      shots={f.shots}
      busy={f.analyzing}
      adding={f.adding}
      start={f.leftHint}
      onAdd={(b) => void f.addShots(b)}
      onRemove={f.removeShot}
      onAnalyze={(text, replaces) => void f.analyze(text, replaces)}
    />
  ) : null;
}
const photos = (n: number) => Array.from({ length: n }, (_, i) => new Blob([`${i}`]));
const remove = (n: number) => fireEvent.click(screen.getByRole('button', { name: `Foto ${n} entfernen` }));
const undo = (i: number) => act(async () => toasts.undo[i]!.back());
const ids = () => flow.shots.map((s) => s.id);

beforeEach(() => {
  cleanup();
  db = new UserDb(`photo-undo-${uuidv7()}`);
  toasts.undo.length = 0;
  enqueuePhotos.mockClear();
  sessionStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});

it('puts a photo back at its place', async () => {
  render(<Harness />);
  await act(() => flow.addShots(photos(3)));
  const blob = flow.shots[1]!.blob;
  remove(2);
  expect(ids()).toEqual([1, 3]);
  expect(toasts.undo[0]!.text).toBe('Foto entfernt');
  await undo(0);
  expect(ids()).toEqual([1, 2, 3]);
  expect(flow.shots[1]!.blob).toBe(blob);
});

it('the last photo comes back with the hint and the entries it replaces', async () => {
  storeAssistantHint('mit Butter', ['e1']);
  render(<Harness />);
  await act(() => flow.addShots(photos(1)));
  fireEvent.change(screen.getByLabelText('Hinweis für die Analyse (optional)'), {
    target: { value: 'mit viel Butter' },
  });
  remove(1);
  expect(screen.queryByRole('list', { name: 'Fotos' })).toBeNull();
  await undo(0);
  fireEvent.submit(document.getElementById('photo-preview')!);
  await waitFor(() => expect(enqueuePhotos).toHaveBeenCalled());
  expect(enqueuePhotos.mock.calls[0]![1]).toMatchObject({ text: 'mit viel Butter', replaces: ['e1'] });
});

it('no way back once the photos are dropped, analysed or the page is left, or five are there again', async () => {
  const view = render(<Harness />);
  await act(() => flow.addShots(photos(5)));
  remove(1);
  await act(() => flow.addShots(photos(1)));
  expect(toasts.undo[0]!.open).toBe(false);
  await undo(0);
  expect(ids()).toEqual([2, 3, 4, 5, 6]);

  remove(1);
  act(() => flow.clearShots());
  await undo(1);
  expect(ids()).toEqual([]);

  await act(() => flow.addShots(photos(2)));
  remove(1);
  await act(() => flow.analyze(''));
  await undo(2);
  expect(ids()).toEqual([]);

  await act(() => flow.addShots(photos(2)));
  remove(1);
  view.unmount();
  expect(toasts.undo[3]!.open).toBe(false);
});
