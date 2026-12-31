import {
  DEFAULT_MEAL_NAMES,
  MAX_CUSTOM_MEAL_NAMES,
  MAX_POSES,
  posesOf,
  SETTINGS_ID,
  uuidv7,
} from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditableNameList } from '@/components/EditableNameList';
import {
  addOwnMealName,
  ownMealNames,
  removeOwnMealName,
  renameOwnMealName,
  renameStandardMealNameWithUndo,
  resetStandardMealNames,
  restoreOwnMealName,
  saveStandardMealNames,
  undoRenameOwnMealName,
  undoRenameStandardMealName,
  undoResetStandardMealNames,
} from '@/db/diaryMeals';
import { UserDb } from '@/db/dexie';
import {
  addPose,
  addProgressPhoto,
  removePhotos,
  removePose,
  renamePose,
  restorePose,
  restorePoseRename,
} from '@/db/progressPhotos';
import { DEFAULT_SETTINGS, saveSettings } from '@/db/settings';
import { MealNamesPage } from '@/features/more/MealNamesPage';
import { PosesPage } from '@/features/more/PosesPage';

const notifyMock = vi.hoisted(() => {
  const undo = vi.fn<(message: string, onUndo: () => void) => void>();
  const error = vi.fn<(message: string) => void>();
  const success = vi.fn<(message: string) => void>();
  return { undo, error, success };
});
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), { ...notifyMock, dismiss: vi.fn() }),
}));
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate: vi.fn(), history: { back: vi.fn(), length: 1 } }),
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
}));

let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`names-${uuidv7()}`);
  notifyMock.undo.mockClear();
  notifyMock.error.mockClear();
  notifyMock.success.mockClear();
});
afterEach(() => cleanup());

const settingsOf = async (d: UserDb) => (await d.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
const fill = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${i}`);
/** Deletes a name by the red trash at its row's end (the visible way; the swipe is the other). */
async function deleteByTrash(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: `„${name}“ löschen` }));
}
/** Swipes the row of `name` to the left (touch) and taps the delete button the swipe uncovers. */
async function deleteBySwipe(name: string) {
  const row = await screen.findByRole('button', { name: new RegExp(`^${name}$`) });
  // The row binds its swipe listeners in an effect that may not have run when the row first shows.
  await act(async () => {});
  // Fingers swipe through touch events (`SwipeRow`).
  const at = (x: number) => {
    const t = [{ identifier: 1, clientX: x, clientY: 100, target: row }];
    return { touches: t, changedTouches: t };
  };
  fireEvent.touchStart(row, at(300));
  fireEvent.touchMove(row, at(240));
  fireEvent.touchMove(row, at(180));
  fireEvent.touchEnd(row, { ...at(180), touches: [] });
  fireEvent.click(row); // the click that follows the gesture opens nothing
  const action = row
    .closest('li')!
    .querySelector<HTMLButtonElement>(`button[aria-label="„${name}“ löschen"][aria-hidden="false"]`);
  expect(action).not.toBeNull();
  fireEvent.click(action!);
}
/** Renames a name through its dialog (a standard name's button says it cannot be deleted). */
async function renameInDialog(from: string, to: string) {
  fireEvent.click(
    await screen.findByRole('button', { name: new RegExp(`^${from}(, kann nicht gelöscht werden)?$`) }),
  );
  fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: to } });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
}
const photo = (pose: string | null) =>
  addProgressPhoto(sessionDb, {
    full: new ArrayBuffer(4),
    thumb: new ArrayBuffer(2),
    width: 3,
    height: 4,
    takenAt: '2026-12-01T08:00',
    takenAtSource: 'manual',
    dayStartHour: 5,
    pose,
  });
const poseOf = async (id: string) => (await sessionDb.progressPhotos.get(id))?.pose;
/** Runs the "Rückgängig" of the last undo toast and lets its promise settle. */
async function tapUndo() {
  const onUndo = notifyMock.undo.mock.calls.at(-1)![1];
  await act(async () => {
    onUndo();
    await new Promise((r) => setTimeout(r, 50));
  });
}

describe('poses: remove and restore', () => {
  it('removes a pose by its name and puts it back at its place', async () => {
    const d = sessionDb;
    await saveSettings(d, { poses: ['Front', 'Seite', 'Rücken'] });
    expect(await removePose(d, 'seite')).toBe(1);
    expect(posesOf(await settingsOf(d))).toEqual(['Front', 'Rücken']);
    expect(await removePose(d, 'Seite')).toBe(-1);
    expect(await restorePose(d, 'Seite', 1)).toBe('restored');
    expect(posesOf(await settingsOf(d))).toEqual(['Front', 'Seite', 'Rücken']);
    expect(await restorePose(d, 'Seite', 1)).toBe('known');
    expect(posesOf(await settingsOf(d))).toEqual(['Front', 'Seite', 'Rücken']);
  });

  it('answers full instead of writing when the list filled up meanwhile', async () => {
    const d = sessionDb;
    const full = fill('Pose', MAX_POSES);
    await saveSettings(d, { poses: full });
    expect(await removePose(d, 'Pose 3')).toBe(3);
    expect(await addPose(d, 'Neu')).toBe('Neu');
    expect(await restorePose(d, 'Pose 3', 3)).toBe('full');
    expect(posesOf(await settingsOf(d))).toHaveLength(MAX_POSES);
    expect(posesOf(await settingsOf(d))).not.toContain('Pose 3');
  });
});

describe('own meal names: remove and restore', () => {
  it('removes a name by its name and puts it back at its place', async () => {
    const d = sessionDb;
    for (const n of ['Kuchen', 'Brunch', 'Kino']) await addOwnMealName(d, n);
    expect(await removeOwnMealName(d, 'brunch')).toBe(1);
    expect(ownMealNames(await settingsOf(d))).toEqual(['Kuchen', 'Kino']);
    expect(await removeOwnMealName(d, 'Brunch')).toBe(-1);
    expect(await restoreOwnMealName(d, 'Brunch', 1)).toBe('restored');
    expect(ownMealNames(await settingsOf(d))).toEqual(['Kuchen', 'Brunch', 'Kino']);
    expect(await restoreOwnMealName(d, 'Brunch', 1)).toBe('known');
  });

  it('answers full instead of throwing when the list filled up meanwhile', async () => {
    const d = sessionDb;
    await saveSettings(d, { customMealNames: fill('Name', MAX_CUSTOM_MEAL_NAMES) });
    expect(await removeOwnMealName(d, 'Name 5')).toBe(5);
    expect(await addOwnMealName(d, 'Neu')).toBe('added');
    await expect(restoreOwnMealName(d, 'Name 5', 5)).resolves.toBe('full');
    expect(ownMealNames(await settingsOf(d))).toHaveLength(MAX_CUSTOM_MEAL_NAMES);
  });
});

describe('own meal names: rename', () => {
  it('renames in place, allows a correction of the same name and refuses a name already listed', async () => {
    const d = sessionDb;
    for (const n of ['Kuchn', 'Kino']) await addOwnMealName(d, n);
    expect(await renameOwnMealName(d, 'Kuchn', 'Kuchen')).toBe('renamed');
    expect(ownMealNames(await settingsOf(d))).toEqual(['Kuchen', 'Kino']);
    expect(await renameOwnMealName(d, 'Kino', 'kuchen')).toBe('known');
    expect(await renameOwnMealName(d, 'Kino', DEFAULT_MEAL_NAMES[0]!.toLowerCase())).toBe('known');
    expect(await renameOwnMealName(d, 'Kino', 'KINO')).toBe('renamed');
    expect(await renameOwnMealName(d, 'Brunch', 'Zmorge')).toBe('missing');
    expect(ownMealNames(await settingsOf(d))).toEqual(['Kuchen', 'KINO']);
  });
});

describe('own meal names: undo of a rename', () => {
  it('puts the old name back at its place', async () => {
    const d = sessionDb;
    for (const n of ['Kuchn', 'Kino']) await addOwnMealName(d, n);
    await renameOwnMealName(d, 'Kuchn', 'Kuchen');
    expect(await undoRenameOwnMealName(d, { from: 'Kuchn', to: 'Kuchen' })).toBe('restored');
    expect(ownMealNames(await settingsOf(d))).toEqual(['Kuchn', 'Kino']);
  });

  it('leaves a name alone that was renamed again or removed since', async () => {
    const d = sessionDb;
    for (const n of ['Kuchn', 'Kino']) await addOwnMealName(d, n);
    await renameOwnMealName(d, 'Kuchn', 'Kuchen');
    await renameOwnMealName(d, 'Kuchen', 'Torte');
    expect(await undoRenameOwnMealName(d, { from: 'Kuchn', to: 'Kuchen' })).toBe('changed');
    expect(ownMealNames(await settingsOf(d))).toEqual(['Torte', 'Kino']);
    await removeOwnMealName(d, 'Torte');
    expect(await undoRenameOwnMealName(d, { from: 'Kuchn', to: 'Torte' })).toBe('changed');
    expect(ownMealNames(await settingsOf(d))).toEqual(['Kino']);
  });

  it('does not bring back a name that is taken meanwhile', async () => {
    const d = sessionDb;
    await addOwnMealName(d, 'Kuchn');
    await renameOwnMealName(d, 'Kuchn', 'Kuchen');
    await addOwnMealName(d, 'kuchn');
    expect(await undoRenameOwnMealName(d, { from: 'Kuchn', to: 'Kuchen' })).toBe('known');
    expect(ownMealNames(await settingsOf(d))).toEqual(['Kuchen', 'kuchn']);
  });
});

describe('standard meal names: undo of a rename', () => {
  it('restores the names and the unset legacyMealNames of the first rename', async () => {
    const d = sessionDb;
    await saveSettings(d, {});
    const before = await settingsOf(d);
    const rename = await renameStandardMealNameWithUndo(d, 1, 'Zmittag');
    expect(rename).toEqual({ index: 1, from: DEFAULT_MEAL_NAMES[1], to: 'Zmittag', legacy: null });
    expect((await settingsOf(d)).legacyMealNames).toEqual([...DEFAULT_MEAL_NAMES]);
    expect(await undoRenameStandardMealName(d, rename!)).toBe(true);
    const after = await settingsOf(d);
    expect(after.mealNames).toEqual(before.mealNames);
    expect(after.legacyMealNames).toBeNull();
  });

  it('keeps legacyMealNames when it was set before', async () => {
    const d = sessionDb;
    await renameStandardMealNameWithUndo(d, 0, 'Zmorge');
    const rename = await renameStandardMealNameWithUndo(d, 2, 'Znacht');
    expect(await undoRenameStandardMealName(d, rename!)).toBe(true);
    expect((await settingsOf(d)).mealNames).toEqual([
      'Zmorge',
      DEFAULT_MEAL_NAMES[1],
      DEFAULT_MEAL_NAMES[2],
      DEFAULT_MEAL_NAMES[3],
    ]);
    expect((await settingsOf(d)).legacyMealNames).toEqual([...DEFAULT_MEAL_NAMES]);
  });

  it('keeps a rename of another standard name made since, and its legacy names', async () => {
    const d = sessionDb;
    const rename = await renameStandardMealNameWithUndo(d, 0, 'Zmorge');
    await renameStandardMealNameWithUndo(d, 2, 'Znacht');
    expect(await undoRenameStandardMealName(d, rename!)).toBe(true);
    expect((await settingsOf(d)).mealNames[2]).toBe('Znacht');
    expect((await settingsOf(d)).mealNames[0]).toBe(DEFAULT_MEAL_NAMES[0]);
    expect((await settingsOf(d)).legacyMealNames).toEqual([...DEFAULT_MEAL_NAMES]);
  });

  it('does nothing when the name was changed again since', async () => {
    const d = sessionDb;
    const rename = await renameStandardMealNameWithUndo(d, 0, 'Zmorge');
    await renameStandardMealNameWithUndo(d, 0, 'Frühstück am Morgen');
    expect(await undoRenameStandardMealName(d, rename!)).toBe(false);
    expect((await settingsOf(d)).mealNames[0]).toBe('Frühstück am Morgen');
  });

  it('answers null for an unchanged or empty name', async () => {
    const d = sessionDb;
    expect(await renameStandardMealNameWithUndo(d, 0, DEFAULT_MEAL_NAMES[0]!)).toBeNull();
    expect(await renameStandardMealNameWithUndo(d, 0, '  ')).toBeNull();
    expect(await renameStandardMealNameWithUndo(d, 9, 'X')).toBeNull();
    expect((await settingsOf(d)).legacyMealNames).toBeNull();
  });
});

describe('poses: rename', () => {
  it('renames the pose and moves its photos (trash included), the undo brings both back', async () => {
    const d = sessionDb;
    await saveSettings(d, { poses: ['Front', 'Seitte', 'Rücken'] });
    const a = await photo('Seitte');
    const b = await photo('seitte');
    const c = await photo('Front');
    await removePhotos(d, [b]);
    const result = await renamePose(d, 'Seitte', 'Seite');
    expect(result).toMatchObject({ from: 'Seitte', to: 'Seite' });
    expect(posesOf(await settingsOf(d))).toEqual(['Front', 'Seite', 'Rücken']);
    expect([await poseOf(a), await poseOf(b), await poseOf(c)]).toEqual(['Seite', 'Seite', 'Front']);
    expect(await d.outbox.count()).toBeGreaterThan(0);
    await restorePoseRename(d, result as Exclude<typeof result, string>);
    expect(posesOf(await settingsOf(d))).toEqual(['Front', 'Seitte', 'Rücken']);
    expect([await poseOf(a), await poseOf(b), await poseOf(c)]).toEqual(['Seitte', 'seitte', 'Front']);
  });

  it('refuses a name another pose has and leaves the photos alone', async () => {
    const d = sessionDb;
    await saveSettings(d, { poses: ['Front', 'Seite'] });
    const a = await photo('Seite');
    expect(await renamePose(d, 'Seite', 'front')).toBe('known');
    expect(await renamePose(d, 'Weg', 'Neu')).toBe('missing');
    expect(posesOf(await settingsOf(d))).toEqual(['Front', 'Seite']);
    expect(await poseOf(a)).toBe('Seite');
  });
});

describe('standard meal names', () => {
  it('renames by index and keeps what another device renamed meanwhile', async () => {
    const d = sessionDb;
    // This device still shows the defaults while another one renames the dinner.
    await saveStandardMealNames(d, [
      DEFAULT_MEAL_NAMES[0]!,
      DEFAULT_MEAL_NAMES[1]!,
      'Znacht',
      DEFAULT_MEAL_NAMES[3]!,
    ]);
    await renameStandardMealNameWithUndo(d, 0, 'Zmorge');
    expect((await settingsOf(d)).mealNames).toEqual([
      'Zmorge',
      DEFAULT_MEAL_NAMES[1],
      'Znacht',
      DEFAULT_MEAL_NAMES[3],
    ]);
    expect((await settingsOf(d)).legacyMealNames).toEqual([...DEFAULT_MEAL_NAMES]);
  });

  it('undoes "Standard-Namen wiederherstellen" only while the defaults still hold', async () => {
    const d = sessionDb;
    await saveStandardMealNames(d, ['A', 'B', 'C', 'D']);
    const before = await resetStandardMealNames(d);
    expect(before).toEqual(['A', 'B', 'C', 'D']);
    expect(await resetStandardMealNames(d)).toBeNull();
    // Another device renames one meal after the reset: the undo must not overwrite it.
    await renameStandardMealNameWithUndo(d, 2, 'Znacht');
    expect(await undoResetStandardMealNames(d, before!)).toBe(false);
    expect((await settingsOf(d)).mealNames[2]).toBe('Znacht');
    expect((await settingsOf(d)).mealNames[0]).toBe(DEFAULT_MEAL_NAMES[0]);
  });

  it('undoes the reset when nothing changed since', async () => {
    const d = sessionDb;
    await saveStandardMealNames(d, ['A', 'B', 'C', 'D']);
    const before = await resetStandardMealNames(d);
    expect(await undoResetStandardMealNames(d, before!)).toBe(true);
    expect((await settingsOf(d)).mealNames).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('EditableNameList', () => {
  it('keeps rows of equal names apart and renames the one tapped', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Host() {
      const [names, setNames] = useState(['Snack', 'Snack', 'Abend']);
      return (
        <EditableNameList
          noun="Mahlzeit"
          names={names}
          maxLength={40}
          empty="leer"
          onRename={async (index, name) => setNames(names.map((n, i) => (i === index ? name : n)))}
        />
      );
    }
    render(<Host />);
    const list = screen.getByRole('list', { name: 'Mahlzeit' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(errors.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false);
    fireEvent.click(within(list).getAllByText('Snack')[1]!);
    const field = await screen.findByRole('textbox', { name: 'Name' });
    fireEvent.change(field, { target: { value: 'Nachmittag' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual(['Snack', 'Nachmittag', 'Abend']),
    );
    errors.mockRestore();
  });

  it('keeps the add dialog open with the typed name and the refusal under the field', async () => {
    const onAdd = vi.fn(async (name: string) => (name === 'Front' ? '„Front“ gibt es schon' : null));
    render(<EditableNameList noun="Pose" names={['Front']} maxLength={30} empty="leer" onAdd={onAdd} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pose hinzufügen' }));
    const field = (await screen.findByRole('textbox', { name: 'Name' })) as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'Front' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
    expect(within(screen.getByRole('dialog')).getByText('„Front“ gibt es schon')).toBeTruthy();
    expect(notifyMock.error).not.toHaveBeenCalled();
    expect(field.value).toBe('Front');
    // Typing clears the message.
    fireEvent.change(field, { target: { value: 'Seite' } });
    expect(field.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText('„Front“ gibt es schon')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onAdd).toHaveBeenLastCalledWith('Seite');
  });

  it('shows an error when the undo fails instead of an unhandled rejection', async () => {
    render(
      <EditableNameList
        noun="Pose"
        names={['Front']}
        maxLength={30}
        empty="leer"
        onRemove={async () => async () => {
          throw new Error('kaputt');
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '„Front“ löschen' }));
    await waitFor(() => expect(notifyMock.undo).toHaveBeenCalled());
    await tapUndo();
    expect(notifyMock.error).toHaveBeenCalledWith('Unerwarteter Fehler. Versuche es erneut');
  });
});

describe('the two pages are one page', () => {
  /** The markup with its own words taken out (title, noun, names), so only the look is left. */
  function shapeOf(el: Element, words: string[]) {
    let html = el.outerHTML;
    for (const w of words) html = html.split(w).join('§');
    return html.replace(/(id|aria-controls|aria-labelledby)="[^"]*"/g, '');
  }
  /** The card without its rows: title, one list, the add button. */
  function cardShape(section: Element, words: string[]) {
    const copy = section.cloneNode(true) as Element;
    copy.querySelectorAll('li').forEach((li) => li.remove());
    return shapeOf(copy, words);
  }

  it('both pages are one card with one list and the add button at its foot', async () => {
    await saveSettings(sessionDb, { poses: ['Vorne', 'Seite'], customMealNames: ['Vorne', 'Seite'] });
    const poses = render(<PosesPage />);
    const posesCard = (await screen.findByRole('heading', { level: 2, name: 'Posen' })).closest('section')!;
    // A row places itself in an effect that may not have run when the card first shows.
    await act(async () => {});
    expect(posesCard.querySelectorAll('ul')).toHaveLength(1);
    const posesShape = cardShape(posesCard, ['Posen', 'Pose']);
    const poseRow = shapeOf(within(posesCard).getAllByRole('listitem')[0]!, ['Vorne']);
    poses.unmount();
    render(<MealNamesPage />);
    const card = (await screen.findByRole('heading', { level: 2, name: 'Mahlzeiten-Namen' })).closest(
      'section',
    )!;
    await act(async () => {});
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(card.querySelectorAll('ul')).toHaveLength(1);
    expect(cardShape(card, ['Mahlzeiten-Namen', 'Name'])).toBe(posesShape);
    // An own name is the same row as a pose.
    const ownRow = within(card).getAllByRole('listitem')[DEFAULT_MEAL_NAMES.length]!;
    expect(ownRow.textContent).toBe('Vorne');
    expect(shapeOf(ownRow, ['Vorne'])).toBe(poseRow);
  });

  it('every row is the rename button with the pencil; an own name has the trash right of it, the dialog none', async () => {
    await saveSettings(sessionDb, { customMealNames: ['Kuchen'] });
    render(<MealNamesPage />);
    const list = await screen.findByRole('list', { name: 'Name' });
    const rows = within(list).getAllByRole('listitem');
    // The visible names (the words of the lock are for screen readers only).
    const visible = (row: Element) => {
      const copy = row.cloneNode(true) as Element;
      copy.querySelectorAll('.sr-only').forEach((e) => e.remove());
      return copy.textContent;
    };
    expect(rows.map(visible)).toEqual([...DEFAULT_MEAL_NAMES, 'Kuchen']);
    for (const [i, row] of rows.slice(0, DEFAULT_MEAL_NAMES.length).entries()) {
      // A standard name: the rename button alone, no trash, no swipe; the trash's place holds the grey
      // lock inside the button (a tap there renames too), and the name says it cannot be deleted.
      expect(within(row).getAllByRole('button')).toHaveLength(1);
      expect(row.querySelector('[data-slot=swipe-content]')).toBeNull();
      const open = within(row).getByRole('button');
      expect(open.className).toContain('min-h-14');
      expect(open.querySelector('[data-row-end]')).not.toBeNull();
      const place = open.querySelector('[data-row-end-reserved]')!;
      expect(place.className).toContain('w-11');
      const lock = place.querySelector('svg')!;
      expect(lock.getAttribute('class')).toContain('lucide-lock');
      expect(lock.getAttribute('class')).toContain('size-5');
      expect(lock.getAttribute('class')).toContain('text-muted-foreground');
      expect(lock.getAttribute('aria-hidden')).toBe('true');
      expect(open.textContent).toBe(`${DEFAULT_MEAL_NAMES[i]}, kann nicht gelöscht werden`);
    }
    // An own name: the rename button with the pencil, then the 44 px red trash outside it, and the swipe.
    const own = rows.at(-1)!;
    const [open, trash] = within(own).getAllByRole('button');
    expect(open!.textContent).toBe('Kuchen');
    expect(open!.querySelector('[data-row-end]')).not.toBeNull();
    expect(open!.querySelector('[data-row-end-reserved]')).toBeNull();
    expect(open!.querySelector('.lucide-lock')).toBeNull();
    expect(trash!.getAttribute('aria-label')).toBe('„Kuchen“ löschen');
    expect(open!.contains(trash!)).toBe(false);
    expect(trash!.closest('[data-row-trailing]')).not.toBeNull();
    expect(own.querySelector('[data-slot=swipe-content]')).not.toBeNull();
    // Neither rename dialog carries a trash.
    for (const row of [rows[0]!, own]) {
      fireEvent.click(within(row).getAllByRole('button')[0]!);
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('heading', { name: 'Umbenennen' })).toBeTruthy();
      expect(within(dialog).queryByRole('button', { name: /löschen/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
  });

  it('a tap on the lock of a standard name opens its rename dialog like the rest of the row', async () => {
    render(<MealNamesPage />);
    const row = await screen.findByRole('button', {
      name: `${DEFAULT_MEAL_NAMES[0]}, kann nicht gelöscht werden`,
    });
    fireEvent.click(row.querySelector('[data-row-end-reserved] svg')!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Umbenennen' })).toBeTruthy();
    expect((within(dialog).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe(
      DEFAULT_MEAL_NAMES[0],
    );
  });

  it('Posen: every pose has the pencil and the trash, no row a lock', async () => {
    await saveSettings(sessionDb, { poses: ['Vorne', 'Seite'] });
    render(<PosesPage />);
    const list = await screen.findByRole('list', { name: 'Pose' });
    for (const row of within(list).getAllByRole('listitem')) {
      expect(within(row).getAllByRole('button')).toHaveLength(2);
      expect(row.querySelector('[data-row-end-reserved]')).toBeNull();
    }
  });

  it('a list that deletes nothing keeps its pencils on the end line (no lock)', async () => {
    render(
      <EditableNameList
        noun="Pose"
        names={['Vorne']}
        maxLength={30}
        empty="leer"
        onRename={async () => null}
      />,
    );
    const row = await screen.findByRole('button', { name: 'Vorne' });
    expect(row.querySelector('[data-row-end-reserved]')).toBeNull();
    expect(row.querySelector('.lucide-lock')).toBeNull();
    expect(row.className).not.toContain('pr-2');
  });

  it('a list without renaming keeps the trash at the row end, hanging into its padding, and swipes', async () => {
    render(
      <EditableNameList
        noun="Pose"
        names={['Vorne']}
        maxLength={30}
        empty="leer"
        onRemove={async () => null}
      />,
    );
    const trash = await screen.findByRole('button', { name: '„Vorne“ löschen' });
    // The row is swiped away too: it stands in the swipe's sliding layer.
    const row = trash.closest('[data-slot=swipe-content]')!.firstElementChild!;
    // No padding override on the row; the action's place takes back the 8 px above and below.
    expect(row.className).toContain('min-h-14');
    expect(row.className).toContain('py-2');
    expect(trash.parentElement!.className).toContain('-my-2');
  });

  it('the reset stands under the list only while the standard names differ', async () => {
    render(<MealNamesPage />);
    await screen.findByRole('list', { name: 'Name' });
    expect(screen.queryByRole('button', { name: 'Standard-Namen wiederherstellen' })).toBeNull();
    await renameStandardMealNameWithUndo(sessionDb, 0, 'Zmorge');
    fireEvent.click(await screen.findByRole('button', { name: 'Standard-Namen wiederherstellen' }));
    await waitFor(() =>
      expect(notifyMock.undo).toHaveBeenCalledWith('Standard-Namen wiederhergestellt', expect.any(Function)),
    );
    expect((await settingsOf(sessionDb)).mealNames).toEqual([...DEFAULT_MEAL_NAMES]);
    await tapUndo();
    expect((await settingsOf(sessionDb)).mealNames[0]).toBe('Zmorge');
  });

  it('an empty pose list says "Keine Posen"', async () => {
    await saveSettings(sessionDb, { poses: [] });
    render(<PosesPage />);
    expect(await screen.findByText('Keine Posen')).toBeTruthy();
  });
});

describe('pages', () => {
  it('Posen: the undo of a delete says so when the list is full again', async () => {
    await saveSettings(sessionDb, { poses: fill('Pose', MAX_POSES) });
    render(<PosesPage />);
    await deleteByTrash('Pose 2');
    await waitFor(() =>
      expect(notifyMock.undo).toHaveBeenCalledWith('„Pose 2“ gelöscht', expect.any(Function)),
    );
    await addPose(sessionDb, 'Neu');
    await tapUndo();
    expect(notifyMock.error).toHaveBeenCalledWith(`Höchstens ${MAX_POSES} Posen`);
    expect(posesOf(await settingsOf(sessionDb))).not.toContain('Pose 2');
  });

  it('Posen: the undo puts a deleted pose back at its place', async () => {
    await saveSettings(sessionDb, { poses: ['Front', 'Seite', 'Rücken'] });
    render(<PosesPage />);
    await deleteByTrash('Seite');
    await waitFor(() =>
      expect(notifyMock.undo).toHaveBeenCalledWith('„Seite“ gelöscht', expect.any(Function)),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(posesOf(await settingsOf(sessionDb))).toEqual(['Front', 'Rücken']);
    await tapUndo();
    expect(posesOf(await settingsOf(sessionDb))).toEqual(['Front', 'Seite', 'Rücken']);
    expect(notifyMock.error).not.toHaveBeenCalled();
  });

  it('Mahlzeiten-Namen: the undo of a delete says so when the list is full again', async () => {
    await saveSettings(sessionDb, { customMealNames: fill('Name', MAX_CUSTOM_MEAL_NAMES) });
    render(<MealNamesPage />);
    await deleteByTrash('Name 4');
    await waitFor(() => expect(notifyMock.undo).toHaveBeenCalled());
    await addOwnMealName(sessionDb, 'Neu');
    await tapUndo();
    expect(notifyMock.error).toHaveBeenCalledWith(`Höchstens ${MAX_CUSTOM_MEAL_NAMES} eigene Namen`);
  });

  it('Mahlzeiten-Namen: a refused name keeps the add dialog open', async () => {
    await addOwnMealName(sessionDb, 'Kuchen');
    render(<MealNamesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Name hinzufügen' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'kuchen' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await within(screen.getByRole('dialog')).findByText('„kuchen“ gibt es schon')).toBeTruthy();
    expect(notifyMock.error).not.toHaveBeenCalled();
    expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('kuchen');
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kuchen']);
  });

  it('Mahlzeiten-Namen: an own name is renamed in its dialog, with undo', async () => {
    await addOwnMealName(sessionDb, 'Kuchn');
    render(<MealNamesPage />);
    await renameInDialog('Kuchn', 'Kuchen');
    await waitFor(() => expect(notifyMock.undo).toHaveBeenCalledWith('Umbenannt', expect.any(Function)));
    expect(notifyMock.success).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kuchen']);
    await tapUndo();
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kuchn']);
    expect(notifyMock.error).not.toHaveBeenCalled();
  });

  it('Mahlzeiten-Namen: a standard name is renamed with undo, which restores the names exactly', async () => {
    render(<MealNamesPage />);
    await renameInDialog(DEFAULT_MEAL_NAMES[0]!, 'Zmorge');
    await waitFor(() => expect(notifyMock.undo).toHaveBeenCalledWith('Umbenannt', expect.any(Function)));
    expect((await settingsOf(sessionDb)).mealNames[0]).toBe('Zmorge');
    expect((await settingsOf(sessionDb)).legacyMealNames).toEqual([...DEFAULT_MEAL_NAMES]);
    await tapUndo();
    expect((await settingsOf(sessionDb)).mealNames).toEqual([...DEFAULT_MEAL_NAMES]);
    expect((await settingsOf(sessionDb)).legacyMealNames).toBeNull();
  });

  it('Posen: a pose already offered is refused under the add field', async () => {
    await saveSettings(sessionDb, { poses: ['Front', 'Seite'] });
    render(<PosesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pose hinzufügen' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'front' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await within(screen.getByRole('dialog')).findByText('„front“ gibt es schon')).toBeTruthy();
    expect(posesOf(await settingsOf(sessionDb))).toEqual(['Front', 'Seite']);
  });

  it('both rename dialogs are titled "Umbenennen"', async () => {
    await saveSettings(sessionDb, { poses: ['Front'] });
    render(<PosesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Front$/ }));
    expect(
      within(await screen.findByRole('dialog')).getByRole('heading', { name: 'Umbenennen' }),
    ).toBeTruthy();
  });

  it('Mahlzeiten-Namen: a name already listed is refused under the field, the dialog stays open', async () => {
    for (const n of ['Kuchen', 'Kino']) await addOwnMealName(sessionDb, n);
    render(<MealNamesPage />);
    await renameInDialog('Kino', DEFAULT_MEAL_NAMES[1]!);
    const field = (await screen.findByRole('textbox', { name: 'Name' })) as HTMLInputElement;
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
    expect(
      within(screen.getByRole('dialog')).getByText(`„${DEFAULT_MEAL_NAMES[1]}“ gibt es schon`),
    ).toBeTruthy();
    expect(field.value).toBe(DEFAULT_MEAL_NAMES[1]);
    expect(notifyMock.error).not.toHaveBeenCalled();
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kuchen', 'Kino']);
    // Typing clears the message.
    fireEvent.change(field, { target: { value: 'Kinoabend' } });
    expect(field.getAttribute('aria-invalid')).toBeNull();
  });

  it('Mahlzeiten-Namen: an own name is deleted by its trash with undo', async () => {
    for (const n of ['Kuchen', 'Kino']) await addOwnMealName(sessionDb, n);
    render(<MealNamesPage />);
    await deleteByTrash('Kuchen');
    await waitFor(() =>
      expect(notifyMock.undo).toHaveBeenCalledWith('„Kuchen“ gelöscht', expect.any(Function)),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kino']);
    await tapUndo();
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kuchen', 'Kino']);
  });

  it('Posen: renaming moves the photos, the undo brings back list and photos', async () => {
    await saveSettings(sessionDb, { poses: ['Front', 'Seitte'] });
    const a = await photo('Seitte');
    render(<PosesPage />);
    await renameInDialog('Seitte', 'Seite');
    await waitFor(() => expect(notifyMock.undo).toHaveBeenCalledWith('Umbenannt', expect.any(Function)));
    expect(posesOf(await settingsOf(sessionDb))).toEqual(['Front', 'Seite']);
    expect(await poseOf(a)).toBe('Seite');
    await tapUndo();
    expect(posesOf(await settingsOf(sessionDb))).toEqual(['Front', 'Seitte']);
    expect(await poseOf(a)).toBe('Seitte');
    expect(notifyMock.error).not.toHaveBeenCalled();
  });

  it('Posen: a pose already offered is refused under the field', async () => {
    await saveSettings(sessionDb, { poses: ['Front', 'Seite'] });
    render(<PosesPage />);
    await renameInDialog('Seite', 'front');
    expect(await screen.findByText('„front“ gibt es schon')).toBeTruthy();
    expect(posesOf(await settingsOf(sessionDb))).toEqual(['Front', 'Seite']);
  });

  it('Mahlzeiten-Namen: renaming writes only the tapped name', async () => {
    render(<MealNamesPage />);
    fireEvent.click(await screen.findByText(DEFAULT_MEAL_NAMES[0]!));
    // Another device renames the dinner while the dialog is open.
    await saveStandardMealNames(sessionDb, [
      DEFAULT_MEAL_NAMES[0]!,
      DEFAULT_MEAL_NAMES[1]!,
      'Znacht',
      DEFAULT_MEAL_NAMES[3]!,
    ]);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'Zmorge' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(notifyMock.undo).toHaveBeenCalledWith('Umbenannt', expect.any(Function)));
    expect((await settingsOf(sessionDb)).mealNames).toEqual([
      'Zmorge',
      DEFAULT_MEAL_NAMES[1],
      'Znacht',
      DEFAULT_MEAL_NAMES[3],
    ]);
  });
});

describe('deleting by a swipe', () => {
  it('Mahlzeiten-Namen: an own name is swiped away with undo, without opening the dialog', async () => {
    for (const n of ['Kuchen', 'Kino']) await addOwnMealName(sessionDb, n);
    render(<MealNamesPage />);
    await deleteBySwipe('Kuchen');
    await waitFor(() =>
      expect(notifyMock.undo).toHaveBeenCalledWith('„Kuchen“ gelöscht', expect.any(Function)),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kino']);
    await tapUndo();
    expect(ownMealNames(await settingsOf(sessionDb))).toEqual(['Kuchen', 'Kino']);
  });

  it('Posen: a pose is swiped away with undo', async () => {
    await saveSettings(sessionDb, { poses: ['Front', 'Seite', 'Rücken'] });
    render(<PosesPage />);
    await deleteBySwipe('Seite');
    await waitFor(async () => expect(posesOf(await settingsOf(sessionDb))).toEqual(['Front', 'Rücken']));
    expect(notifyMock.undo).toHaveBeenCalledWith('„Seite“ gelöscht', expect.any(Function));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Mahlzeiten-Namen: a standard name cannot be swiped', async () => {
    render(<MealNamesPage />);
    const row = await screen.findByRole('button', {
      name: `${DEFAULT_MEAL_NAMES[0]}, kann nicht gelöscht werden`,
    });
    expect(row.closest('[data-slot=swipe-content]')).toBeNull();
    expect(row.closest('li')!.querySelector('button[aria-label$="löschen"]')).toBeNull();
  });
});

describe('a list that changes while its rename dialog is open', () => {
  function open(names: string[], fixed?: number) {
    const onRename = vi.fn(async () => null);
    const list = (now: string[]) => (
      <EditableNameList noun="Pose" empty="" names={now} maxLength={40} onRename={onRename} fixed={fixed} />
    );
    const { rerender } = render(list(names));
    return { onRename, change: (now: string[]) => rerender(list(now)) };
  }
  const rename = async (from: RegExp, to: string, change: () => void) => {
    fireEvent.click(screen.getByRole('button', { name: from }));
    const dialog = await screen.findByRole('dialog');
    change();
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: to } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    return dialog;
  };

  it('renames the name that was opened, not the one in its place now', async () => {
    const { onRename, change } = open(['Vorne', 'Seite', 'Hinten']);
    await rename(/Seite/, 'Profil', () => change(['Seite', 'Hinten']));
    await waitFor(() => expect(onRename).toHaveBeenCalledWith(0, 'Profil'));
  });
  it('says so when it is gone', async () => {
    const { onRename, change } = open(['Vorne', 'Seite']);
    const dialog = await rename(/Seite/, 'Profil', () => change(['Vorne']));
    expect(await within(dialog).findByText('„Seite“ gibt es nicht mehr')).toBeTruthy();
    expect(onRename).not.toHaveBeenCalled();
  });
  it('finds a standard name by its place', async () => {
    const { onRename, change } = open(['Frühstück', 'Snack'], 2);
    await rename(/Snack/, 'Abends', () => change(['Frühstück', 'Imbiss']));
    await waitFor(() => expect(onRename).toHaveBeenCalledWith(1, 'Abends'));
  });
});
