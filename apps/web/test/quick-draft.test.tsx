import { uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CLIPBOARD_TTL_MS } from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { PhotoPage } from '@/features/ai/PhotoPage';
import {
  pruneQuickDraft,
  QUICK_DRAFT_KEY,
  readQuickDraft,
  writeQuickDraft,
} from '@/features/foods/quickDraft';
import { emptyQuickEntry } from '@/features/foods/QuickEntryFields';

/** "Eingeben" keeps what was typed on the device, as long as the clipboard keeps a copy. */

let db: UserDb;
let search: Record<string, unknown>;
const toasts = vi.hoisted(() => ({ note: vi.fn(), success: vi.fn(), error: vi.fn(), undo: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify: Object.assign(toasts.note, toasts) }));
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useSearch: () => search,
  useNavigate: () => vi.fn(async () => {}),
  useRouter: () => ({ history: {} }),
  Link: () => null,
}));
vi.mock('@/components/Page', async (original) => ({
  ...(await original<object>()),
  Page: ({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) => (
    <>
      {children}
      {footer}
    </>
  ),
}));
vi.mock('@/components/HeaderMealPicker', () => ({ HeaderMealPicker: () => null }));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
vi.mock('@/features/ai/CameraStep', () => ({ CameraCapture: () => <p>Kamera</p> }));
vi.mock('@/features/ai/queue', () => ({ processQueue: async () => {}, leaveAnalysis: async () => {} }));
vi.mock('@/lib/api', async (original) => ({
  ...(await original<object>()),
  endpoints: { aiStatus: async () => ({ enabled: true }) },
}));
vi.mock('@/lib/logFlow', async (original) => ({
  ...(await original<object>()),
  useReturnToDiary: () => async () => {},
}));

const START = new Date(2026, 11, 18, 12).getTime();
const MIN = 60_000;
const at = (min: number) => vi.setSystemTime(START + min * MIN);
const text = () => screen.findByLabelText<HTMLTextAreaElement>('Was hast du gegessen?');
const type = async (value: string) => fireEvent.change(await text(), { target: { value } });
const stored = async () => (await db.kv.get(QUICK_DRAFT_KEY))?.value;
const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));
const remove = () => screen.queryByRole('button', { name: 'Entwurf löschen' });
/** Leaves the page and opens the form again, as after a reload. */
async function reopen(over: object = {}) {
  cleanup();
  search = { ...search, ...over };
  render(<PhotoPage />);
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  db = new UserDb(`quick-draft-${uuidv7()}`);
  search = { date: '2026-12-18', meal: 1, form: true };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('shows what was typed again, until the time of the clipboard is over', async () => {
  expect(CLIPBOARD_TTL_MS).toBe(30 * MIN);
  await reopen();
  await type('Döner');
  at(29);
  await reopen();
  expect((await text()).value).toBe('Döner');
  // Opening it did not extend it.
  at(30);
  await reopen();
  expect((await text()).value).toBe('');
  await waitFor(async () => expect(await stored()).toBeUndefined());
});

it('counts from the last change, reads without writing and prunes only an expired one', async () => {
  const entry = { ...emptyQuickEntry(), text: 'Döner' };
  await writeQuickDraft(db, entry, START);
  await writeQuickDraft(db, entry, START + 20 * MIN);
  expect(await readQuickDraft(db, START + 49 * MIN)).toMatchObject({ entry });
  expect(await readQuickDraft(db, START + 50 * MIN)).toBeNull();
  expect(await stored()).toBeDefined();
  await pruneQuickDraft(db, START + 49 * MIN);
  expect(await stored()).toBeDefined();
  await pruneQuickDraft(db, START + 50 * MIN);
  expect(await stored()).toBeUndefined();
});

it('never empties the open form, and the way over the camera asks the age again', async () => {
  const { rerender } = render(<PhotoPage />);
  await type('Döner');
  at(45);
  const old = await stored();
  await act(() => db.kv.put({ key: QUICK_DRAFT_KEY, value: old }));
  await settle();
  expect((await text()).value).toBe('Döner');
  const go = async (form: boolean) => {
    search = { ...search, form };
    rerender(<PhotoPage />);
    await settle();
  };
  await go(false);
  await go(true);
  expect((await text()).value).toBe('');
});

it('"Entwurf löschen" shows only with something typed, empties form and storage, and can be taken back', async () => {
  await reopen();
  await text();
  expect(remove()).toBeNull();
  await type('Döner');
  await act(async () => fireEvent.click(remove()!));
  await settle();
  expect((await text()).value).toBe('');
  expect(await stored()).toBeUndefined();
  expect(remove()).toBeNull();
  expect(toasts.undo).toHaveBeenCalledWith('Entwurf gelöscht', expect.any(Function));
  const undo = toasts.undo.mock.calls[0]![1] as () => void;
  at(1);
  await act(async () => undo());
  await settle();
  expect((await text()).value).toBe('Döner');

  // Something typed since stays.
  await act(async () => fireEvent.click(remove()!));
  await type('Suppe');
  await act(async () => undo());
  await settle();
  expect((await text()).value).toBe('Suppe');
  expect(toasts.note).toHaveBeenCalledWith('Entwurf inzwischen neu geändert');
});

it('emptied fields leave no draft', async () => {
  await reopen();
  await type('Döner');
  await type('');
  await settle();
  expect(await stored()).toBeUndefined();
  expect((await text()).value).toBe('');
});

it('logs into the day and meal the form is opened with now, and is gone then', async () => {
  await reopen();
  await type('Döner');
  fireEvent.change(screen.getByLabelText('Kalorien'), { target: { value: '700' } });
  await reopen({ date: '2026-12-17', meal: 2 });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Eintragen' })));
  await waitFor(async () => expect(await db.foodEntries.count()).toBe(1));
  const [entry] = await db.foodEntries.toArray();
  expect(entry).toMatchObject({ date: '2026-12-17', meal: 2, note: 'Döner', nutrients: { ENERCC: 700 } });
  await waitFor(async () => expect(await stored()).toBeUndefined());
});

it('without a draft the form stands in the very tap that opens it', async () => {
  search = { ...search, form: false };
  const { rerender } = render(<PhotoPage />);
  await settle();
  search = { ...search, form: true };
  rerender(<PhotoPage />);
  expect(screen.queryByLabelText('Was hast du gegessen?')).not.toBeNull();
});
