import {
  addDays,
  EXERCISE_TYPES,
  metFor,
  SYNC_SCHEMAS,
  trainingKcal,
  type Intensity,
  type SyncTable,
} from '@ft/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { menuItems } from './headMenu';
import { openSeeded } from './openSeeded';
import { expectQuickEntrySaved } from './quickEntry';
import { expectMealPage } from './mealName';

/**
 * The diary heads' one ⋯ (plan 2026-12-koepfe-ein-menue, H1) in the built app, by touch: the meal card,
 * the meal page and the training card open it with their add item first, right under the ⋯; an empty
 * card holds add alone. The training card's ⋯, the twin of a diary meal's: "Wie gestern eintragen" recomputes computed kcal with the weight of this day and keeps typed
 * ones, "Als Training speichern" saves every training of the day (a package taken apart, steps never) as
 * one saved training and leaves the diary as it was. The data is pushed as another device would leave
 * it on the server; the diary loads it by the sync.
 */

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`menus-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

type Rec = { table: SyncTable; data: Record<string, unknown> };

/** Pushes records as another device; every record is checked against the shared schema first. */
async function push(page: Page, records: Rec[]) {
  const now = Date.now();
  const wire = records.map((r) => {
    const data = { deleted: false, ...r.data, updatedAt: now };
    SYNC_SCHEMAS[r.table].parse(data);
    return { table: r.table, data };
  });
  await page.evaluate(async (records) => {
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
    const body = (await r.json()) as { rejected: unknown[] };
    if (body.rejected.length > 0) throw new Error(`rejected ${JSON.stringify(body.rejected)}`);
  }, wire);
}

const sportName = (key: string) => EXERCISE_TYPES.find((t) => t.key === key)!.name;

/** A training entry of `key` on `date`, kcal computed with `kg` unless `kcal` is typed. */
function training(
  id: string,
  date: string,
  key: string,
  minutes: number,
  kg: number,
  loggedAt: number,
  extra: { intensity?: Intensity; kcal?: number; groupId?: string; templateId?: string } = {},
): Rec {
  const type = EXERCISE_TYPES.find((t) => t.key === key)!;
  const intensity = extra.intensity ?? 'moderate';
  const met = metFor(type, intensity);
  return {
    table: 'exerciseEntries',
    data: {
      id,
      date,
      typeKey: key,
      name: type.name,
      minutes,
      intensity,
      met,
      weightKg: kg,
      kcal: extra.kcal ?? trainingKcal(met, kg, minutes),
      loggedAt,
      note: null,
      templateId: extra.templateId ?? null,
      groupId: extra.groupId ?? null,
      groupName: null,
      steps: null,
      distanceM: null,
      purgedAt: null,
    },
  };
}

const trainingCard = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: 'Training' }) });

const fmtKcal = (n: number) => n.toLocaleString('de-DE');
const fmtDay = (iso: string) => iso.split('-').reverse().join('.');

/** Loads the diary until the pushed trainings arrived. */
async function openDiary(page: Page, expectText: string) {
  await openSeeded(page, '/', trainingCard(page).getByText(expectText).first());
}

test('training ⋯ "Wie gestern eintragen": kcal with the weight of this day, typed kcal stay, undo', async ({
  page,
}) => {
  await register(page);
  const today = await appDay(page, 0);
  const yesterday = addDays(today, -1);
  const t0 = Date.now() - 3 * 3600_000;
  await push(page, [
    { table: 'weightEntries', data: { id: `w:${yesterday}`, date: yesterday, kg: 80, purgedAt: null } },
    { table: 'weightEntries', data: { id: `w:${today}`, date: today, kg: 70, purgedAt: null } },
    training('y-run', yesterday, 'running', 60, 80, t0 - 86_400_000),
    training('y-yoga', yesterday, 'yoga', 20, 80, t0 - 86_400_000 + 1, { kcal: 123 }),
    training('t-bike', today, 'cycling', 30, 70, t0),
  ]);
  await openDiary(page, sportName('cycling'));

  const card = trainingCard(page);
  await card.getByRole('button', { name: 'Aktionen für Training' }).tap();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Training eintragen',
    'Wie gestern eintragen',
    'Kopieren',
    'Als Training speichern',
    'Alle Trainings löschen',
  ]);
  await menu.getByRole('menuitem', { name: 'Wie gestern eintragen' }).tap();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'Trainings von gestern eingetragen' });
  await expect(toast).toBeVisible();

  const runMet = metFor(EXERCISE_TYPES.find((t) => t.key === 'running')!);
  const run = card.locator('[data-row]').filter({ hasText: sportName('running') });
  const yoga = card.locator('[data-row]').filter({ hasText: sportName('yoga') });
  // 60 minutes of running computed again with today's 70 kg (yesterday's 80 kg gave more).
  await expect(run).toContainText(`+${fmtKcal(trainingKcal(runMet, 70, 60))}`);
  expect(trainingKcal(runMet, 70, 60)).toBeLessThan(trainingKcal(runMet, 80, 60));
  await expect(yoga).toContainText('+123');

  await toast.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(run).toHaveCount(0);
  await expect(yoga).toHaveCount(0);
  await expect(card.locator('[data-row]').filter({ hasText: sportName('cycling') })).toBeVisible();
});

test('training ⋯ "Als Training speichern": every activity of the day, a package taken apart, no steps', async ({
  page,
}) => {
  await register(page);
  const today = await appDay(page, 0);
  const t0 = Date.now() - 3 * 3600_000;
  await push(page, [
    {
      table: 'exerciseTemplates',
      data: {
        id: 'tpl-upper',
        name: 'Oberkörper',
        typeKey: 'strength',
        typeName: sportName('strength'),
        minutes: 45,
        intensity: 'moderate',
        note: null,
        extraItems: [
          { typeKey: 'running', typeName: sportName('running'), minutes: 20, intensity: 'light', note: null },
        ],
        pinned: null,
        photoId: null,
        purgedAt: null,
      },
    },
    training('t-bike', today, 'cycling', 30, 80, t0),
    training('t-g1', today, 'strength', 45, 80, t0 + 1, { groupId: 'pkg-1', templateId: 'tpl-upper' }),
    training('t-g2', today, 'running', 20, 80, t0 + 2, {
      intensity: 'light',
      groupId: 'pkg-1',
      templateId: 'tpl-upper',
    }),
    {
      ...training(`s:${today}`, today, 'walking', 60, 80, t0 + 3),
      data: {
        ...training(`s:${today}`, today, 'walking', 60, 80, t0 + 3).data,
        typeKey: 'steps',
        name: 'Schritte',
        steps: 8000,
        distanceM: 6000,
      },
    },
  ]);
  await openDiary(page, 'Oberkörper');
  const card = trainingCard(page);
  const rowsBefore = await card.locator('[data-row]').allInnerTexts();

  await card.getByRole('button', { name: 'Aktionen für Training' }).tap();
  await page.getByRole('menuitem', { name: 'Als Training speichern' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Training speichern' });
  // Only the name is asked (plan 2026-12-angleichung, B).
  await expect(dialog.getByText(/werden/)).toHaveCount(0);
  await expect(dialog.getByLabel('Name')).toHaveValue(`Training ${fmtDay(today)}`);
  await dialog.getByLabel('Name').fill('Mein Tag');
  await dialog.getByRole('button', { name: 'Training speichern' }).click();
  await expect(page.getByText('„Mein Tag“ gespeichert')).toBeVisible();

  // On the server: one saved training with the activities in diary order, no steps, no kcal.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const { changes } = await (await fetch('/api/sync/pull?since=0')).json();
          const t = changes.find(
            (c: { table: string; data: { name?: string } }) =>
              c.table === 'exerciseTemplates' && c.data.name === 'Mein Tag',
          )?.data as
            | { typeKey: string; extraItems: { typeKey: string; minutes: number }[] | null; pinned: unknown }
            | undefined;
          return t
            ? [[t.typeKey], ...(t.extraItems ?? []).map((i) => [i.typeKey, i.minutes])].flat().join(' ') +
                (t.pinned ? ' pinned' : '')
            : null;
        }),
      { timeout: 15_000 },
    )
    .toBe('cycling strength 45 running 20');

  // The diary stays as it was: the package is still one row, nothing attached to the new training.
  // Read once the dialog is gone: while it closes the page behind is hidden from role queries, the card too.
  await expect(dialog).toHaveCount(0);
  expect(await card.locator('[data-row]').allInnerTexts()).toEqual(rowsBefore);
  await page.goto('/trainings');
  await expect(page.getByText('Mein Tag', { exact: true })).toBeVisible();
});

test('the training card with steps only: its ⋯ holds "Training eintragen" alone', async ({ page }) => {
  await register(page);
  const today = await appDay(page, 0);
  const steps = training(`s:${today}`, today, 'walking', 60, 80, Date.now() - 3600_000);
  await push(page, [
    { ...steps, data: { ...steps.data, typeKey: 'steps', name: 'Schritte', steps: 8000, distanceM: 6000 } },
  ]);
  await openDiary(page, '8.000');
  await trainingCard(page).getByRole('button', { name: 'Aktionen für Training' }).tap();
  expect(await menuItems(page)).toEqual(['Training eintragen']);
  await page.getByRole('menuitem', { name: 'Training eintragen' }).tap();
  await expect(page).toHaveURL(new RegExp(`/exercise\\?date=${today}`));
});

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

/** Opens a head's ⋯ by touch: the menu shows at once beside the ⋯, add first. */
async function openByTouch(page: Page, trigger: Locator, first: string) {
  // Held as an element: an open menu hides the rest of the page from the accessibility tree.
  const handle = (await trigger.elementHandle())!;
  await trigger.tap();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  const items = menu.getByRole('menuitem');
  await expect(items.first()).toHaveText(first);
  // Right at the ⋯: under it, or above it where the room below is short (Radix flips the menu), its right
  // edge at the ⋯'s; under it the add item is the row next to the finger.
  const t = (await handle.boundingBox())!;
  const box = (await menu.boundingBox())!;
  const below = box.y >= t.y + t.height - 1;
  if (below) expect(box.y - (t.y + t.height)).toBeLessThan(12);
  else expect(t.y - (box.y + box.height)).toBeLessThan(12);
  expect(Math.abs(box.x + box.width - (t.x + t.width))).toBeLessThan(24);
  if (below) expect((await items.first().boundingBox())!.y - box.y).toBeLessThan(12);
  return items;
}

test('by touch: every diary head opens its ⋯ with the add item first, under the ⋯, and it goes there', async ({
  page,
}) => {
  await register(page);
  const today = await appDay(page, 0);
  // An empty day first: the empty meal card and the empty training card.
  await openDiary(page, 'Training eintragen');
  let items = await openByTouch(
    page,
    mealCard(page, 'Frühstück').getByRole('button', { name: 'Aktionen für Frühstück' }),
    'Essen eintragen',
  );
  await expect(items).toHaveCount(1);
  await page.keyboard.press('Escape');
  items = await openByTouch(
    page,
    trainingCard(page).getByRole('button', { name: 'Aktionen für Training' }),
    'Training eintragen',
  );
  await expect(items).toHaveCount(1);
  await page.keyboard.press('Escape');

  // A logged breakfast and a training.
  await push(page, [training('t-bike', today, 'cycling', 30, 80, Date.now() - 3600_000)]);
  await page.goto('/photo?form=1&meal=0');
  await page.getByLabel('Was hast du gegessen?').fill('Joghurt');
  await page.getByLabel('Kalorien').fill('150');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expectQuickEntrySaved(page);
  await openDiary(page, sportName('cycling'));

  // Meal card: two taps to the camera page of that meal.
  const card = mealCard(page, 'Frühstück');
  items = await openByTouch(
    page,
    card.getByRole('button', { name: 'Aktionen für Frühstück' }),
    'Essen eintragen',
  );
  await expect(items).toHaveText(['Essen eintragen', 'Kopieren', 'Als Meal speichern', 'Mahlzeit löschen']);
  await items.first().tap();
  await expect(page).toHaveURL(/\/photo\?.*meal=0.*dm=/);
  await expect(page.getByRole('button', { name: /^Mahlzeit: Frühstück/ })).toBeVisible();

  // Training card: the same place, the same order.
  await page.goto('/');
  items = await openByTouch(
    page,
    trainingCard(page).getByRole('button', { name: 'Aktionen für Training' }),
    'Training eintragen',
  );
  await expect(items).toHaveText([
    'Training eintragen',
    'Kopieren',
    'Als Training speichern',
    'Alle Trainings löschen',
  ]);
  await items.first().tap();
  await expect(page).toHaveURL(new RegExp(`/exercise\\?date=${today}`));

  // Meal page: the same menu as its card.
  await page.goto('/');
  await mealCard(page, 'Frühstück')
    .getByRole('link', { name: /^Frühstück, / })
    .tap();
  await expectMealPage(page);
  items = await openByTouch(
    page,
    page.getByRole('button', { name: 'Aktionen für Frühstück' }),
    'Essen eintragen',
  );
  await expect(items).toHaveText(['Essen eintragen', 'Kopieren', 'Als Meal speichern', 'Mahlzeit löschen']);
  await items.first().tap();
  await expect(page).toHaveURL(/\/photo\?.*meal=0.*dm=/);
});
