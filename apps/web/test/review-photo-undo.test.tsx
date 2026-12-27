import { uuidv7, type AiAnalysisResult } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { ResultEditor } from '@/features/ai/ReviewStep';

/** The X of a photo in the AI review: the undo of every photo (`usePhotoUndo`), none after the review is gone. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db, useSessionContext: () => ({ serverInfo: null }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));
const toasts = vi.hoisted(() => ({ undo: [] as { text: string; back: () => void; open: boolean }[] }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (text: string, back: () => void) => toasts.undo.push({ text, back, open: true }) - 1,
    dismiss: (id: number) => void (toasts.undo[id]!.open = false),
  }),
}));

beforeEach(() => {
  db = new UserDb(`rpu-${uuidv7()}`);
  toasts.undo.length = 0;
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => cleanup());

it('puts the photo back at its place; a review that is gone gets none back', async () => {
  const item: AiQueueItem = {
    createdAt: 1,
    date: '2026-12-18',
    meal: 1,
    text: '',
    status: 'done',
    result: {
      analysisId: 'a',
      items: [],
      notes: null,
      model: 'm',
      usage: { costUsd: 0 },
    } as unknown as AiAnalysisResult,
    draft: { meal: 1, mealName: 'Nudeln', rows: [] },
  };
  const localId = (await db.aiQueue.add(item)) as number;
  for (let i = 0; i < 2; i++)
    await db.aiPhotos.add({ localId, bytes: new ArrayBuffer(3), type: 'image/jpeg' } as never);
  const ids = async () => (await db.aiPhotos.where('localId').equals(localId).sortBy('id')).map((p) => p.id);
  const before = await ids();
  const view = render(<ResultEditor item={{ ...item, localId }} busy={false} onClose={() => {}} />);
  const removeFirst = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Foto 1 entfernen' }));
    await waitFor(async () => expect(await ids()).toEqual([before[1]]));
  };

  await removeFirst();
  await waitFor(() => expect(toasts.undo.map((t) => t.text)).toEqual(['Foto entfernt']));
  await act(async () => toasts.undo[0]!.back());
  await waitFor(async () => expect(await ids()).toEqual(before));

  await removeFirst();
  await waitFor(() => expect(toasts.undo).toHaveLength(2));
  view.unmount();
  expect(toasts.undo[1]!.open).toBe(false);
  toasts.undo[1]!.back();
  await new Promise((r) => setTimeout(r, 30));
  expect(await ids()).toEqual([before[1]]);
});
