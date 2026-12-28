import { uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveRecord } from '@/db/write';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { findNameTitle } from './rename';

// The portions of one own food in its editor, with the undo toasts that were shown and dismissed.
const { undo, dismiss } = vi.hoisted(() => {
  const shown: string[] = [];
  return {
    undo: vi.fn((message: string, _onUndo: () => void) => `toast-${shown.push(message)}`),
    dismiss: vi.fn(),
  };
});

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useParams: () => ({ id: 'f1' }),
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { back: vi.fn(), length: 1 } }),
  useBlocker: () => ({ status: 'idle' }),
}));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), undo, dismiss }),
}));

let db: UserDb;
beforeEach(async () => {
  db = new UserDb(`food-portions-${uuidv7()}`);
  await saveRecord(db, 'customFoods', {
    id: 'f1',
    name: 'Magerquark',
    brand: null,
    barcode: null,
    unit: 'g',
    nutrients: { ENERCC: 67, PROT625: 12, CHO: 4, FAT: 0.2 },
    portions: [{ label: 'Becher', grams: 250 }],
  });
  undo.mockClear();
  dismiss.mockClear();
});
afterEach(cleanup);

async function open() {
  const view = render(<CustomFoodPage />);
  await findNameTitle();
  return view;
}
const stored = async () => (await db.customFoods.get('f1'))!.portions;

describe('CustomFoodPage portions', () => {
  it('removes a portion with the red trash and undo puts it back', async () => {
    await open();
    const trash = screen.getByRole('button', { name: '„Becher“ löschen' });
    // The editor's way to remove a part: the red trash, as on the poses page (fotos.md 2.1).
    expect(trash.querySelector('svg')!.getAttribute('class')).toContain('text-destructive');
    fireEvent.click(trash);
    expect(screen.queryByText('Becher')).toBeNull();
    expect(undo.mock.calls.map(([message]) => message)).toEqual(['„Becher“ entfernt']);
    act(() => undo.mock.calls[0]![1]());
    expect(screen.getByText('Becher')).toBeTruthy();
  });

  it('closes the undo toast when the form is left, so it never acts on a form that is gone', async () => {
    const { unmount } = await open();
    fireEvent.click(screen.getByRole('button', { name: '„Becher“ löschen' }));
    expect(dismiss).not.toHaveBeenCalled();
    unmount();
    expect(dismiss).toHaveBeenCalledWith(undo.mock.results[0]!.value);
  });

  it('a toast already used for undo is not dismissed again', async () => {
    const { unmount } = await open();
    fireEvent.click(screen.getByRole('button', { name: '„Becher“ löschen' }));
    act(() => undo.mock.calls[0]![1]());
    unmount();
    expect(dismiss).not.toHaveBeenCalled();
  });

  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;

  it('a tap on a portion changes it: "2,35" is saved with the food', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Becher/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Eigene Portion' }));
    fireEvent.change(dialog.getByLabelText('Menge'), { target: { value: '2,35' } });
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Übernehmen' })));
    fireEvent.click(save());
    await waitFor(async () => expect(await stored()).toEqual([{ label: 'Becher', grams: 2.35 }]));
  });

  it('a second portion of a name takes the place of the first', async () => {
    await open();
    type('Bezeichnung', 'Becher');
    type('Menge', '2,35');
    fireEvent.click(screen.getByRole('button', { name: 'Portion speichern' }));
    expect(screen.getAllByText('Becher')).toHaveLength(1);
    expect(screen.getByText('2,35')).toBeTruthy();
  });

  it('a portion typed but not added with the plus is saved too', async () => {
    await open();
    expect(save().disabled).toBe(true);
    type('Bezeichnung', 'Bonbon');
    type('Menge', '2,35');
    fireEvent.click(save());
    await waitFor(async () =>
      expect(await stored()).toEqual([
        { label: 'Becher', grams: 250 },
        { label: 'Bonbon', grams: 2.35 },
      ]),
    );
  });

  it('half a portion is refused at its field, never dropped', async () => {
    await open();
    type('Bezeichnung', 'Bonbon');
    fireEvent.click(save());
    expect(screen.getByText('Menge angeben')).toBeTruthy();
    expect(await stored()).toHaveLength(1);
  });

  it('a portion added under the name of a removed one gives way to it on undo', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: '„Becher“ löschen' }));
    type('Bezeichnung', 'Becher');
    type('Menge', '100');
    fireEvent.click(screen.getByRole('button', { name: 'Portion speichern' }));
    expect(screen.getByText('100')).toBeTruthy();
    act(() => undo.mock.calls[0]![1]());
    expect(screen.getAllByText('Becher')).toHaveLength(1);
    expect(screen.getByText('250')).toBeTruthy();
  });
});
