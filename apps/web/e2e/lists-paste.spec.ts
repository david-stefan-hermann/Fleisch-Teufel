import { SYNC_SCHEMAS } from '@ft/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { pageMenuItems, pickFromPage } from './headMenu';
import { rename, shownName } from './rename';
import { swipe, toastsSoFar, type PathStep } from './swipe';
import { openSeeded } from './openSeeded';

/**
 * Duplicating own things on the lists under "Mehr" (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`,
 * A): copy a row (a short swipe right with real touch in Chromium; WebKit gets no touch moves from
 * Playwright, so there the row's keyboard button copies), tap the paste item of the list head's ⋯, the "new"
 * editor opens with the same name, change the name, "Speichern": both exist. The same run for Meals,
 * Eigene Lebensmittel and Trainings; Eigene Sportarten has its dialog instead of an editor page.
 */

const COPY: PathStep[] = [{ dx: 70, speed: 600 }];

const ids = { meal: 'lp-meal', photo: 'lp-photo', food: 'lp-food', training: 'lp-training' };

async function register(page: Page) {
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    const seen: string[] = [];
    (window as unknown as { __toasts: string[] }).__toasts = seen;
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof HTMLElement) {
            const toasts = n.matches('[data-sonner-toast]')
              ? [n]
              : [...n.querySelectorAll('[data-sonner-toast]')];
            for (const t of toasts)
              seen.push(t.querySelector('[data-title]')?.textContent ?? t.textContent ?? '');
          }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`paste-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/** A saved meal with a photo, an own food with a barcode and a saved training, as another device left them. */
async function seed(page: Page) {
  await page.evaluate(async (path) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [400, 300];
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#c0392b';
    g.fillRect(0, 0, 400, 300);
    const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/jpeg', 0.85));
    const r = await fetch(path, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: blob });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
  }, `/api/photos/${ids.photo}`);
  const now = Date.now();
  const records = [
    {
      table: 'meals',
      data: {
        id: ids.meal,
        deleted: false,
        name: 'Pasta-Teller',
        items: [
          {
            foodId: 'bls:E401032',
            source: 'bls',
            name: 'Spaghetti gekocht',
            brand: null,
            grams: 200,
            portionLabel: '1 g',
            portionGrams: 1,
            quantity: 200,
            per100: { ENERCC: 150 },
            nutrients: { ENERCC: 300 },
          },
        ],
        photoId: ids.photo,
        cookedGrams: null,
        purgedAt: null,
      },
    },
    {
      table: 'customFoods',
      data: {
        id: ids.food,
        deleted: false,
        name: 'Omas Apfelkuchen',
        brand: 'Oma',
        barcode: '4006040000001',
        unit: 'g',
        nutrients: { ENERCC: 285, PROT625: 4, CHO: 38, FAT: 13 },
        portions: [{ label: 'Stück', grams: 120 }],
      },
    },
    {
      table: 'exerciseTemplates',
      data: {
        id: ids.training,
        deleted: false,
        name: 'Abendruhe',
        typeKey: 'yoga',
        typeName: 'Yoga',
        minutes: 30,
        intensity: 'light',
        note: null,
        extraItems: null,
        pinned: null,
        photoId: null,
        purgedAt: null,
      },
    },
  ] as const;
  const wire = records.map((r) => {
    const data = { ...r.data, updatedAt: now };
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
  }, wire);
}

const rowOf = (page: Page, text: string) =>
  page.locator('main [data-slot=swipe-row]').filter({ hasText: text }).first();

/** Copies a list row: a touch swipe in Chromium, the row's keyboard button in WebKit. */
async function copyRow(page: Page, browserName: string, name: string) {
  const before = (await toastsSoFar(page)).length;
  const row = rowOf(page, name);
  await expect(row).toBeVisible();
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await swipe(page, cdp, row, COPY);
  } else {
    await page.getByRole('button', { name: `„${name}“ kopieren` }).press('Enter');
  }
  await expect.poll(async () => (await toastsSoFar(page)).slice(before)).toEqual([`„${name}“ kopiert`]);
}

/** The list's rows by name. */
const rowNames = (list: Locator) => list.locator('li [data-row-title]').allTextContents();

const CASES = [
  { path: '/meals', list: 'Meals', name: 'Pasta-Teller', noun: 'neues Meal' },
  {
    path: '/custom-foods',
    list: 'Eigene Lebensmittel',
    name: 'Omas Apfelkuchen',
    noun: 'neues Lebensmittel',
  },
  { path: '/trainings', list: 'Trainings', name: 'Abendruhe', noun: 'neues Training' },
] as const;

test('copy, paste, rename and save on Meals, Eigene Lebensmittel and Trainings', async ({
  page,
  browserName,
}) => {
  await register(page);
  await seed(page);
  await openSeeded(page, '/meals', rowOf(page, 'Pasta-Teller'));

  for (const c of CASES) {
    await page.goto(c.path);
    // Before the copy, the clipboard holds the previous list's thing: this list's head has no ⋯.
    await expect.poll(() => pageMenuItems(page)).toEqual([]);
    await copyRow(page, browserName, c.name);
    await expect.poll(() => pageMenuItems(page)).toEqual([`„${c.name}“ als ${c.noun} einfügen`]);
    await pickFromPage(page, `„${c.name}“ als ${c.noun} einfügen`, { how: 'tap' });

    // The copy keeps the name in the title.
    await expect.poll(() => shownName(page)).toBe(c.name);
    if (c.path === '/meals') {
      // The meal's photo and its ingredient came along.
      await expect(page.getByRole('button', { name: 'Foto ändern' })).toBeVisible();
      await expect(page.getByText('Spaghetti gekocht').first()).toBeVisible();
    }
    if (c.path === '/custom-foods') {
      await expect(page.getByText(`Kopie von „${c.name}“`)).toBeVisible();
      // A copy of an own food takes no barcode.
      await expect(page.getByLabel('Barcode (optional)')).toHaveValue('');
    }
    if (c.path === '/trainings') await expect(page.getByText('Yoga').first()).toBeVisible();

    await rename(page, `${c.name} 2`);
    await page.getByRole('button', { name: 'Speichern', exact: true }).tap();
    await expect(page).toHaveURL(new RegExp(`${c.path}$`));
    const list = page.getByRole('list', { name: c.list });
    await expect.poll(() => rowNames(list).then((n) => n.sort())).toEqual([c.name, `${c.name} 2`].sort());
  }
});

test('copy, paste, rename and save on Eigene Sportarten, in its dialog', async ({ page, browserName }) => {
  await register(page);
  // Any seeded list opens the app past the onboarding.
  await seed(page);
  await openSeeded(page, '/meals', rowOf(page, 'Pasta-Teller'));
  await page.goto('/custom-sports');
  const dialog = page.getByRole('dialog', { name: 'Eigene Sportart' });
  await page.getByRole('button', { name: 'Neue Sportart' }).tap();
  await dialog.getByLabel('Name').fill('Paddeln');
  await dialog.getByLabel('MET-Wert').fill('6,5');
  await dialog.getByRole('button', { name: 'Speichern' }).tap();
  await expect(dialog).toHaveCount(0);

  await expect.poll(() => pageMenuItems(page)).toEqual([]);
  await copyRow(page, browserName, 'Paddeln');
  await expect.poll(() => pageMenuItems(page)).toEqual(['„Paddeln“ als neue Sportart einfügen']);
  await pickFromPage(page, '„Paddeln“ als neue Sportart einfügen', { how: 'tap' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Paddeln');
  await expect(dialog.getByLabel('MET-Wert')).toHaveValue('6,5');
  await dialog.getByLabel('Name').fill('Paddeln 2');
  await dialog.getByRole('button', { name: 'Speichern' }).tap();
  await expect
    .poll(() => rowNames(page.getByRole('list', { name: 'Eigene Sportarten' })))
    .toEqual(['Paddeln', 'Paddeln 2']);
});
