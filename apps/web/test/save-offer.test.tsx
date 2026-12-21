import type { MealItem, TrainingItem } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeadMenu, saveItems } from '@/components/HeadMenu';
import { groupMatchesMeal, itemsMatchSaved } from '@/db/groupDraft';
import { activitiesMatchSaved, packageMatchesTraining } from '@/db/trainingGroupDraft';
import { openMenu } from './headMenu';

/**
 * "Save" only where something is not saved yet (plan 2026-12-koepfe-ein-menue, H2): the pure "equal" helpers
 * the group page, the package page, the sport page and the AI review ask before they offer "Als … speichern"
 * or „„…“ aktualisieren“, and the one save rule of `HeadMenu` (update at once, save as new with a name).
 */

afterEach(cleanup);

const item = (
  foodId: string | null,
  name: string,
  grams: number | null,
  quantity = grams ?? 1,
): MealItem => ({
  foodId,
  source: foodId ? 'bls' : 'quick',
  name,
  brand: null,
  grams,
  portionLabel: grams === null ? null : '1 g',
  portionGrams: grams === null ? null : 1,
  quantity,
  per100: null,
  nutrients: { ENERCC: 100 },
});
const MEAL = [item('bls:A', 'Haferflocken', 60), item('bls:M', 'Milch', 200), item(null, 'Honig', 20)];

describe('itemsMatchSaved and groupMatchesMeal: the logged ingredients are their saved meal', () => {
  it('the same items in the same order', () => {
    expect(
      itemsMatchSaved(
        MEAL.map((i) => ({ ...i })),
        MEAL,
      ),
    ).toBe(true);
    expect(groupMatchesMeal({ items: MEAL.map((i) => ({ ...i, entryId: 'e' })) }, { items: MEAL })).toBe(
      true,
    );
  });

  it('scaled items: every amount in one proportion (half the meal)', () => {
    const half = MEAL.map((i) => ({ ...i, grams: i.grams! / 2, quantity: i.quantity / 2 }));
    expect(itemsMatchSaved(half, MEAL)).toBe(true);
  });

  it('rounding of a scaled amount stays equal (within half a gram)', () => {
    const third = MEAL.map((i) => ({ ...i, grams: Math.round(i.grams! / 3) }));
    expect(itemsMatchSaved(third, MEAL)).toBe(true);
  });

  it('one changed amount differs', () => {
    const changed = MEAL.map((i, k) => (k === 1 ? { ...i, grams: 250, quantity: 250 } : i));
    expect(itemsMatchSaved(changed, MEAL)).toBe(false);
  });

  it('reordered, added and removed items differ', () => {
    expect(itemsMatchSaved([MEAL[1]!, MEAL[0]!, MEAL[2]!], MEAL)).toBe(false);
    expect(itemsMatchSaved([...MEAL, item('bls:B', 'Banane', 100)], MEAL)).toBe(false);
    expect(itemsMatchSaved(MEAL.slice(0, 2), MEAL)).toBe(false);
  });

  it('another food under the same name differs; without a food id the name decides', () => {
    expect(itemsMatchSaved([item('bls:X', 'Haferflocken', 60), MEAL[1]!, MEAL[2]!], MEAL)).toBe(false);
    expect(itemsMatchSaved([MEAL[0]!, MEAL[1]!, item(null, 'honig ', 20)], MEAL)).toBe(true);
  });

  it('an empty list is never a saved meal', () => {
    expect(itemsMatchSaved([], MEAL)).toBe(false);
  });
});

const run = (minutes: number): TrainingItem => ({
  typeKey: 'running',
  typeName: 'Laufen',
  minutes,
  intensity: 'moderate',
  note: null,
});
const bike: TrainingItem = {
  typeKey: 'cycling',
  typeName: 'Radfahren',
  minutes: 30,
  intensity: 'vigorous',
  note: 'Berg',
};

describe('activitiesMatchSaved and packageMatchesTraining: the activities are their saved training', () => {
  const template = { ...run(45), extraItems: [bike] };
  const draftItem = (t: TrainingItem) => ({
    entryId: 'e',
    typeKey: t.typeKey,
    name: t.typeName,
    minutes: t.minutes as number | null,
    intensity: t.intensity,
    met: 8,
    stored: null,
    note: t.note ?? '',
    own: null,
  });

  it('the same activities, minutes, intensities and notes', () => {
    expect(packageMatchesTraining({ items: [draftItem(run(45)), draftItem(bike)] }, template)).toBe(true);
  });

  it('changed minutes differ', () => {
    expect(packageMatchesTraining({ items: [draftItem(run(50)), draftItem(bike)] }, template)).toBe(false);
  });

  it('reordered, added and removed activities differ', () => {
    expect(packageMatchesTraining({ items: [draftItem(bike), draftItem(run(45))] }, template)).toBe(false);
    expect(packageMatchesTraining({ items: [draftItem(run(45))] }, template)).toBe(false);
    expect(
      packageMatchesTraining({ items: [draftItem(run(45)), draftItem(bike), draftItem(run(10))] }, template),
    ).toBe(false);
  });

  it('another note or intensity differs; a field without minutes is never equal', () => {
    expect(activitiesMatchSaved([{ ...run(45), note: 'locker' }], [run(45)])).toBe(false);
    expect(activitiesMatchSaved([{ ...run(45), intensity: 'light' }], [run(45)])).toBe(false);
    expect(activitiesMatchSaved([{ ...run(45), minutes: null }], [run(45)])).toBe(false);
    expect(activitiesMatchSaved([{ ...run(45), note: '  ' }], [run(45)])).toBe(true);
  });
});

describe('one save rule for every place (plan 2026-12-angleichung, B)', () => {
  const rule = (saved: { name: string } | null, equal = false) =>
    saveItems({
      thing: 'Meal',
      saved,
      equal,
      defaultName: 'Bowl',
      onUpdate: () => {},
      onSaveNew: () => {},
    });

  it('attached and different: update at once, then save as new with a name', () => {
    const items = rule({ name: 'Frühstück' });
    expect(items.map((i) => i.kind === 'save' && i.label)).toEqual([
      '„Frühstück“ aktualisieren',
      'Als neues Meal speichern',
    ]);
    expect(items[0]!.kind !== 'pin' && items[0]!.dialog).toBeFalsy();
    expect(items[1]!.kind !== 'pin' && typeof items[1]!.dialog).toBe('function');
  });

  it('not attached: one item that asks the name; attached and equal: none', () => {
    expect(rule(null).map((i) => i.kind !== 'pin' && i.label)).toEqual(['Als Meal speichern']);
    expect(rule({ name: 'Frühstück' }, true)).toEqual([]);
    expect(
      saveItems({ thing: 'Training', saved: null, defaultName: 'X', onSaveNew: () => {} }).map(
        (i) => i.kind !== 'pin' && i.label,
      ),
    ).toEqual(['Als Training speichern']);
  });

  it('in the menu: the update acts without a dialog, save as new asks only the name', async () => {
    const onUpdate = vi.fn();
    const onSaveNew = vi.fn();
    render(
      <HeadMenu
        label="Aktionen"
        items={[
          {
            kind: 'save',
            save: { thing: 'Training', saved: { name: 'Gym' }, defaultName: 'Laufen', onUpdate, onSaveNew },
          },
        ]}
      />,
    );
    fireEvent.click(within(await openMenu(document.body, 'Aktionen')).getByText('„Gym“ aktualisieren'));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    fireEvent.click(
      within(await openMenu(document.body, 'Aktionen')).getByText('Als neues Training speichern'),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading').textContent).toBe('Training speichern');
    // No sentence, no choice: only the name.
    expect(dialog.querySelector('[data-slot="dialog-description"]')).toBeNull();
    expect(within(dialog).queryAllByRole('radio')).toEqual([]);
    const field = within(dialog).getByLabelText('Name') as HTMLInputElement;
    expect(field.value).toBe('Laufen');
    fireEvent.change(field, { target: { value: 'Lauf-Runde' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Training speichern' }));
    await waitFor(() => expect(onSaveNew).toHaveBeenCalledWith('Lauf-Runde'));
  });
});
