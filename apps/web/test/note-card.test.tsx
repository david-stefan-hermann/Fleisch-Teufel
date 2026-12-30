import { dayId, uuidv7, type DayNote } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { completeDays, reopenDays, saveDayNote } from '@/db/notes';
import { deleteRecord } from '@/db/write';
import { NoteCard } from '@/features/diary/NoteCard';

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
}));
const toasts = vi.hoisted(() => ({ undo: [] as [string, () => void][], notes: [] as string[] }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign((message: string) => toasts.notes.push(message), {
    error: (message: string) => toasts.notes.push(message),
    undo: (message: string, onUndo: () => void) => toasts.undo.push([message, onUndo]),
  }),
}));
let sessionDb: UserDb;
beforeEach(() => {
  toasts.undo.length = 0;
  toasts.notes.length = 0;
  sessionDb = new UserDb(`n-${uuidv7()}`);
});
afterEach(() => cleanup());

const DATE = '2026-11-10';

describe('NoteCard', () => {
  it('does not save text that was typed and taken back before the debounce', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut');
    const before = (await sessionDb.dayNotes.get(dayId.note(DATE)))!.updatedAt;
    const view = render(<NoteCard date={DATE} />);
    const box = (await screen.findByLabelText('Notiz')) as HTMLTextAreaElement;
    expect(box.value).toBe('Gut');
    fireEvent.change(box, { target: { value: 'Gut geschlafen' } });
    fireEvent.change(box, { target: { value: 'Gut' } });
    // Leaving the day right away flushes what still waits.
    view.unmount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    const rec = await sessionDb.dayNotes.get(dayId.note(DATE));
    expect(rec?.note).toBe('Gut');
    expect(rec?.updatedAt).toBe(before);
  });

  it('saves typed text when the card goes away', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut');
    const view = render(<NoteCard date={DATE} />);
    const box = (await screen.findByLabelText('Notiz')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Gut geschlafen' } });
    view.unmount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });
    expect((await sessionDb.dayNotes.get(dayId.note(DATE)))?.note).toBe('Gut geschlafen');
  });
});

describe('an emptied note', () => {
  const stored = async () => (await sessionDb.dayNotes.get(dayId.note(DATE)))!;
  const box = () => screen.findByLabelText<HTMLTextAreaElement>('Notiz');
  const type = async (value: string) => fireEvent.change(await box(), { target: { value } });
  /** Longer than the note waits before it saves. */
  const pause = () => act(async () => new Promise((r) => setTimeout(r, 800)));
  const undo = (n = 0) => act(async () => toasts.undo[n]![1]());

  /** A version of another device, as the pull stores it. */
  const pulled = async (over: Partial<DayNote>) => {
    const now = await stored();
    await sessionDb.dayNotes.put({ ...now, updatedAt: now.updatedAt + 1000, ...over });
  };

  async function emptied() {
    await saveDayNote(sessionDb, DATE, 'Gut geschlafen');
    const view = render(<NoteCard date={DATE} />);
    await type('');
    await waitFor(() => expect(toasts.undo.map(([m]) => m)).toEqual(['Notiz geleert']), { timeout: 2000 });
    expect((await stored()).note).toBe('');
    return view;
  }

  it('comes back, in the field too', async () => {
    await emptied();
    await undo();
    await waitFor(async () => expect((await box()).value).toBe('Gut geschlafen'));
    expect((await stored()).note).toBe('Gut geschlafen');
    await pause();
    expect((await stored()).note).toBe('Gut geschlafen');
    expect(toasts.notes).toEqual([]);
  });

  it('says nothing for any other change', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut geschlafen');
    render(<NoteCard date={DATE} />);
    await type('Gut');
    await pause();
    await type('Gut, müde');
    await pause();
    expect((await stored()).note).toBe('Gut, müde');
    expect(toasts.undo).toEqual([]);
  });

  it('says so also when the card goes away right after', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut geschlafen');
    const view = render(<NoteCard date={DATE} />);
    await type('');
    view.unmount();
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    await undo();
    await waitFor(async () => expect((await stored()).note).toBe('Gut geschlafen'));
  });

  it('deleted bit by bit with pauses, the whole text comes back, with what was typed just before', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut');
    render(<NoteCard date={DATE} />);
    await type('Gut geschlafen');
    await type('Gut geschl');
    await pause();
    await type('Gut');
    await pause();
    expect((await stored()).note).toBe('Gut');
    expect(toasts.undo).toEqual([]);
    await type('');
    await pause();
    expect(toasts.undo).toHaveLength(1);
    await undo();
    await waitFor(async () => expect((await stored()).note).toBe('Gut geschlafen'));
  });

  it('emptied down to a space, then the space too: the whole text still comes back', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut geschlafen');
    render(<NoteCard date={DATE} />);
    await type(' ');
    await pause();
    expect(toasts.undo).toHaveLength(1);
    await type('');
    await pause();
    expect(toasts.undo).toHaveLength(1);
    await undo();
    await waitFor(async () => expect((await stored()).note).toBe('Gut geschlafen'));
    expect(toasts.notes).toEqual([]);
  });

  it('a first note comes back too, though its last words were never stored', async () => {
    render(<NoteCard date={DATE} />);
    await type('Gut geschlafen');
    await type('Gut');
    await pause();
    await type('');
    await pause();
    await undo();
    await waitFor(async () =>
      expect(await stored()).toMatchObject({ note: 'Gut geschlafen', deleted: false }),
    );
  });

  it.each([
    ['text typed since, not saved yet', () => type('Neu'), 'Neu'],
    ['a note of another device', () => saveDayNote(sessionDb, DATE, 'Vom Tablet'), 'Vom Tablet'],
    [
      'a note written and emptied again, the day closed after it,',
      async () => {
        await saveDayNote(sessionDb, DATE, 'Neu');
        await saveDayNote(sessionDb, DATE, '');
        await completeDays(sessionDb, [DATE]);
      },
      '',
    ],
    ['a note another device emptied, too,', () => pulled({}), ''],
  ])('%s stays', async (_what, newer, note) => {
    await emptied();
    await act(async () => void (await newer()));
    const { completedAt } = await stored();
    await undo();
    await waitFor(() => expect(toasts.notes).toEqual(['Notiz inzwischen neu geändert']));
    await pause();
    expect(await stored()).toMatchObject({ note, completedAt });
  });

  it.each([
    ['closed', () => completeDays(sessionDb, [DATE], 1000), 1000],
    [
      'closed and opened again',
      async () => reopenDays(sessionDb, await completeDays(sessionDb, [DATE], 1000)),
      null,
    ],
    ['closed on another device', () => pulled({ completedAt: 2000 }), 2000],
    [
      'closed after the sync gave the emptied note the time of the server',
      async () => {
        await pulled({ updatedAt: (await stored()).updatedAt - 600_000 });
        await completeDays(sessionDb, [DATE], 1000);
      },
      1000,
    ],
  ])('the day %s since: the text comes back, the day stays so', async (_what, change, completedAt) => {
    const view = await emptied();
    view.unmount();
    await change();
    await undo();
    await waitFor(async () => expect(await stored()).toMatchObject({ note: 'Gut geschlafen', completedAt }));
    expect(toasts.notes).toEqual([]);
  });

  it('a day closed on another device between two steps: the whole text comes back, the day stays closed', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut geschlafen');
    render(<NoteCard date={DATE} />);
    await type('Gut');
    await pause();
    await act(() => pulled({ completedAt: 2000 }));
    await type(' ');
    await pause();
    await act(() => pulled({ completedAt: 3000 }));
    await type('');
    await pause();
    expect(toasts.undo).toHaveLength(1);
    await undo();
    await waitFor(async () =>
      expect(await stored()).toMatchObject({ note: 'Gut geschlafen', completedAt: 3000 }),
    );
  });

  it('a note deleted since stays deleted', async () => {
    await emptied();
    await act(() => deleteRecord(sessionDb, 'dayNotes', dayId.note(DATE)));
    await undo();
    await waitFor(() => expect(toasts.notes).toEqual(['Notiz inzwischen neu geändert']));
    expect((await stored()).deleted).toBe(true);
  });

  it('what another device wrote between two steps of the deletion is not skipped', async () => {
    await saveDayNote(sessionDb, DATE, 'Gut geschlafen');
    render(<NoteCard date={DATE} />);
    await type('Gut');
    await pause();
    await act(async () => void (await saveDayNote(sessionDb, DATE, 'Vom Tablet')));
    await waitFor(async () => expect((await box()).value).toBe('Vom Tablet'));
    await type('');
    await pause();
    await undo();
    await waitFor(async () => expect((await stored()).note).toBe('Vom Tablet'));
  });
});
