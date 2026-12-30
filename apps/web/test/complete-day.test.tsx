import { dayId, uuidv7 } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { completeDays, reopenDays, saveDayNote } from '@/db/notes';
import { saveSettings } from '@/db/settings';
import { deleteRecord, saveRecord } from '@/db/write';
import { CompleteDayPage } from '@/features/day/CompleteDayPage';

/** "Tag abschließen" can be taken back from its toast, like "Alle vergangenen Tage abschließen". */

const date = '2026-12-20';
let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db, useSession: () => ({ db }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => vi.fn(),
  useParams: () => ({ date }),
  useRouter: () => ({ history: { location: { state: {} }, go: vi.fn() } }),
}));
vi.mock('@/components/Page', async (importActual) => ({
  ...(await importActual<typeof import('@/components/Page')>()),
  Page: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => (
    <main>
      {children}
      {footer}
    </main>
  ),
}));
vi.mock('@/lib/history', () => ({ goBackOr: vi.fn() }));
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), undo: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify }));

beforeEach(() => {
  db = new UserDb(`complete-${uuidv7()}`);
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  void db.delete();
});

const stored = () => db.dayNotes.get(dayId.note(date));

async function completeAndUndo(note: string) {
  render(<CompleteDayPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Tag abschließen' }));
  await waitFor(() => expect(notify.undo).toHaveBeenCalledWith('Tag abgeschlossen', expect.any(Function)));
  expect((await stored())!.completedAt).toBeTruthy();
  expect((await stored())!.note).toBe(note);
  expect(notify.success).not.toHaveBeenCalled();
  // The page is left by then; the toast holds only the database and the day.
  cleanup();
  (notify.undo.mock.calls[0]![1] as () => void)();
  await waitFor(async () => expect((await stored())!.completedAt).toBeNull());
  expect((await stored())!.note).toBe(note);
}

describe('the forecast of the day', () => {
  it('goes on from the trend, not from a single weigh-in', async () => {
    await saveSettings(db, {});
    for (const [d, kg] of [
      ['2026-12-18', 80],
      ['2026-12-20', 82],
    ] as const)
      await saveRecord(db, 'weightEntries', { id: dayId.weight(d), date: d, kg });
    await saveRecord(db, 'foodEntries', {
      id: uuidv7(),
      date,
      meal: 0,
      loggedAt: 1,
      foodId: 'bls:brot',
      source: 'bls',
      name: 'Brot',
      brand: null,
      grams: 100,
      portionLabel: '100 g',
      portionGrams: 100,
      quantity: 1,
      per100: { ENERCC: 2000 },
      nutrients: { ENERCC: 2000 },
      mealId: null,
      aiAnalysisId: null,
      groupId: null,
      groupName: null,
      photoId: null,
      photoIds: null,
      note: null,
      diaryMealId: null,
    });
    render(<CompleteDayPage />);
    // Two days of 10 % each: 80 + 0,19 · 2.
    expect(await screen.findByText(/gegenüber 80,4 kg/)).toBeTruthy();
  });
});

describe('"Tag abschließen"', () => {
  it('opens a day without a note again', async () => {
    await completeAndUndo('');
  });

  it('keeps the note of the day, through the completion and its undo', async () => {
    await saveDayNote(db, date, 'Beine schwer');
    await completeAndUndo('Beine schwer');
  });

  it('does not bring back the text of a deleted note', async () => {
    await saveDayNote(db, date, 'weg');
    await deleteRecord(db, 'dayNotes', dayId.note(date));
    await completeAndUndo('');
  });

  it('the undo leaves a note deleted meanwhile deleted', async () => {
    await saveDayNote(db, date, 'weg');
    const closed = await completeDays(db, [date]);
    await deleteRecord(db, 'dayNotes', dayId.note(date));
    await reopenDays(db, closed);
    expect((await stored())!.deleted).toBe(true);
  });
});
