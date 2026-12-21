import type { MealItem, TrainingItem } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SaveMealDialog } from '@/components/SaveMealDialog';
import { SaveTrainingDialog } from '@/components/SaveTrainingDialog';
import { groupMatchesMeal, itemsMatchSaved } from '@/db/groupDraft';
import { activitiesMatchSaved, packageMatchesTraining } from '@/db/trainingGroupDraft';

/**
 * "Save" only where something is not saved yet (plan 2026-12-koepfe-ein-menue, H2): the pure "equal" helpers
 * the group page, the package page, the sport page and the AI review ask before they offer "Als … speichern"
 * or „„…“ aktualisieren“, and the two save dialogs, which preselect the update when they offer it.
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

describe('both save dialogs preselect the update when they offer it', () => {
  it('SaveMealDialog: the update first and chosen, no name field until "Als neues Meal speichern"', () => {
    render(
      <SaveMealDialog
        open
        onOpenChange={() => {}}
        count={3}
        defaultName="Frühstück 20.12."
        existing={{ name: 'Bowl' }}
        onConfirm={() => {}}
      />,
    );
    const options = screen.getAllByRole('radio');
    expect(options.map((o) => o.textContent)).toEqual(['„Bowl“ aktualisieren', 'Als neues Meal speichern']);
    expect(options[0]!.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  it('SaveTrainingDialog: the same order and preselection', () => {
    render(
      <SaveTrainingDialog
        open
        onOpenChange={() => {}}
        count={2}
        defaultName="Training"
        existing={{ name: 'Gym' }}
        onConfirm={() => {}}
      />,
    );
    const options = screen.getAllByRole('radio');
    expect(options.map((o) => o.textContent)).toEqual([
      '„Gym“ aktualisieren',
      'Als neues Training speichern',
    ]);
    expect(options[0]!.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  it('without a saved one both ask only for the name', () => {
    render(<SaveMealDialog open onOpenChange={() => {}} count={1} defaultName="Bowl" onConfirm={() => {}} />);
    expect(screen.queryAllByRole('radio')).toEqual([]);
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Bowl');
  });
});
