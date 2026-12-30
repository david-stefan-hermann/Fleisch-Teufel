import { resolve } from 'node:path';
import { SYNC_SCHEMAS } from '@ft/shared';
import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';
import { appDay } from './days';
import { finger, iosSwipe } from './finger';
import { seedHistory } from './historySeed';
import { openSeeded } from './openSeeded';

/*
 * The scroll memory (`src/lib/scrollPlaces.ts`), in both engines: back finds the place on every long page, without a
 * jump and also when the device is slow to read; each tab keeps its own; the open tab goes to the top.
 */

const IMAGE = resolve(import.meta.dirname, '../test/fixtures/exif/jpeg-no-exif.jpg');

/** An account with every list longer than the screen. */
async function seed(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page, 'places');
  await seedHistory(page, {
    days: 40,
    photos: Array.from({ length: 24 }, (_, i) => ({ ago: i, pose: 'Vorne' })),
    images: [IMAGE],
  });
  const updatedAt = Date.now();
  const n = (i: number) => String(i + 1).padStart(2, '0');
  const records = Array.from({ length: 30 }, (_, i) => [
    {
      table: 'customFoods' as const,
      data: {
        id: `food-${i}`,
        name: `Lebensmittel ${n(i)}`,
        brand: null,
        barcode: null,
        unit: 'g',
        nutrients: { ENERCC: 100 },
        portions: [],
      },
    },
    {
      table: 'meals' as const,
      data: {
        id: `meal-${i}`,
        name: `Gericht ${n(i)}`,
        items: [
          {
            foodId: `food-${i}`,
            source: 'custom',
            name: `Lebensmittel ${n(i)}`,
            brand: null,
            grams: 100,
            portionLabel: '1 g',
            portionGrams: 1,
            quantity: 100,
            per100: { ENERCC: 100 },
            nutrients: { ENERCC: 100 },
          },
        ],
        photoId: null,
        cookedGrams: null,
        purgedAt: null,
      },
    },
    {
      table: 'exerciseTemplates' as const,
      data: {
        id: `training-${i}`,
        name: `Einheit ${n(i)}`,
        typeKey: 'strength',
        typeName: 'Krafttraining',
        minutes: 45,
        intensity: 'moderate',
        note: null,
        extraItems: null,
        pinned: null,
        photoId: null,
        purgedAt: null,
      },
    },
    {
      table: 'customFoods' as const,
      data: {
        id: `gone-${i}`,
        deleted: true,
        name: `Gelöscht ${n(i)}`,
        brand: null,
        barcode: null,
        unit: 'g',
        nutrients: { ENERCC: 100 },
        portions: [],
      },
    },
    { table: 'exerciseTypes' as const, data: { id: `sport-${i}`, name: `Sportart ${n(i)}`, met: 6 } },
    {
      table: 'shoppingLists' as const,
      data: { id: `list-${i}`, name: `Liste ${n(i)}`, position: (i + 1) * 1024, purgedAt: null },
    },
    {
      table: 'shoppingItems' as const,
      data: {
        id: `item-${i}`,
        listId: 'list-0',
        groupId: null,
        text: `Eintrag ${n(i)}`,
        autoNamed: null,
        position: (i + 1) * 1024,
      },
    },
  ])
    .flat()
    .map(({ table, data }) => {
      const full = { deleted: false, ...data, updatedAt };
      SYNC_SCHEMAS[table].parse(full);
      return { table, data: full };
    });
  await page.evaluate(async (records) => {
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok || ((await r.json()) as { rejected: unknown[] }).rejected.length) throw new Error('push');
  }, records);
  // The forecast under the weight chart is open: it comes last and makes the page longer.
  await page.evaluate(() => localStorage.setItem('ft.progress.forecasts', '1'));
  await openSeeded(page, '/meals', page.getByText('Gericht 30'));
}

const SCROLLER = `(document.querySelector('[data-page-shell]') ?? document.scrollingElement)`;
const position = (page: Page) => page.evaluate<number>(`Math.round(${SCROLLER}.scrollTop)`);
const title = (page: Page) => page.getByRole('heading', { level: 1 });
/**
 * The expenditure card of the progress page is computed after the rest and then grows above the weight chart: a place
 * taken before that is not the one the page is left at.
 */
const adviceShown = (page: Page) =>
  expect(page.getByRole('button', { name: 'Später' })).toBeVisible({ timeout: 15_000 });

/** Scrolls to `y`, or as far as the page goes; returns where it stands. */
async function scrollPage(page: Page, y: number): Promise<number> {
  await page.evaluate(`${SCROLLER}.scrollTop = ${y}`);
  await page.waitForTimeout(100);
  return position(page);
}

/** Notes every drawn frame from the next page on: its name and where it stands. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __frames: [string, number][]; __watch: number };
    cancelAnimationFrame(w.__watch);
    w.__frames = [];
    const left = document.querySelector('main');
    const frame = () => {
      if (left?.isConnected) return void (w.__watch = requestAnimationFrame(frame));
      // After the frame's own work, right before the next one begins.
      const box = document.querySelector('[data-page-shell]') ?? document.scrollingElement!;
      w.__frames.push([document.querySelector('h1')?.textContent ?? '', Math.round(box.scrollTop)]);
      w.__watch = requestAnimationFrame(frame);
    };
    frame();
  });
/** Where the page named `name` stood in every frame it was drawn. */
const seen = (page: Page, name: string) =>
  page.evaluate(
    (name) => [
      ...new Set(
        (window as unknown as { __frames: [string, number][] }).__frames
          .filter(([h]) => h === name)
          .map(([, y]) => y),
      ),
    ],
    name,
  );

/** The device answers no read for `ms`: a transaction holds every table. */
const holdDatabase = (page: Page, ms: number) =>
  page.evaluate(async (ms) => {
    const names = (await indexedDB.databases()).map((d) => d.name!);
    await Promise.all(
      names.map(
        (name) =>
          new Promise<void>((ok) => {
            const open = indexedDB.open(name);
            open.onsuccess = () => {
              const db = open.result;
              const stores = [...db.objectStoreNames];
              if (!stores.length) return ok();
              const tx = db.transaction(stores, 'readwrite');
              const until = performance.now() + ms;
              tx.oncomplete = () => db.close();
              const spin = () => {
                ok();
                if (performance.now() < until) tx.objectStore(stores[0]!).count().onsuccess = spin;
              };
              spin();
            };
          }),
      ),
    );
  }, ms);

/** Taps the first link in the middle of the screen, else goes to another page as a link would. */
async function leave(page: Page) {
  const from = page.url();
  const at = await page.evaluate(() => {
    for (const a of document.querySelectorAll<HTMLElement>('main a[href]')) {
      const r = a.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 3, r.top + r.height / 2];
      if (r.top > 150 && r.bottom < innerHeight - 150 && a.contains(document.elementFromPoint(x, y)))
        return { x, y };
    }
    return null;
  });
  if (at) await page.touchscreen.tap(at.x, at.y);
  else await page.evaluate(() => history.pushState(null, '', '/about'));
  await expect(page).not.toHaveURL(from);
  await expect(title(page)).toBeVisible();
  await page.waitForTimeout(150);
}

const PAGES = [
  '/progress',
  '/reports',
  '/meals',
  '/custom-foods',
  '/trainings',
  '/custom-sports',
  '/progress/photos',
  '/add?q=Brot',
  '/exercise?q=Sportart',
  '/shopping',
  '/shopping/list-0',
  '/more',
  '/settings/data',
  '/settings/trash',
  '/settings/creatine',
];

for (const slow of [0, 900])
  test(`back finds the place on every long page${slow ? ', also when the device reads slowly' : ''}`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seed(page);
    for (const url of PAGES)
      await test.step(url, async () => {
        await page.goto(url);
        await expect(title(page)).toBeVisible();
        // A settings page may be short; every other one scrolls.
        await expect
          .poll(() => page.evaluate(`${SCROLLER}.scrollHeight - ${SCROLLER}.clientHeight`), {
            timeout: 15_000,
          })
          .toBeGreaterThan(url.startsWith('/settings') || url === '/more' ? -1 : 400);
        if (url === '/progress') await adviceShown(page);
        await page.waitForTimeout(500);
        const name = (await title(page).textContent())!;
        const y = await scrollPage(page, 380);
        await leave(page);
        expect(await position(page), 'a new page begins at the top').toBe(0);
        if (slow) await holdDatabase(page, slow);
        await watch(page);
        await page.goBack();
        await expect(title(page)).toHaveText(name, { timeout: 15_000 });
        await page.waitForTimeout(slow + 900);
        expect(await seen(page, name)).toEqual([y]);
        // The room kept for the way back has gone.
        expect(
          await page.evaluate(() => document.documentElement.style.getPropertyValue('--page-reserve')),
        ).toBe('');
        expect(await position(page)).toBe(y);
      });
  });

test('each tab keeps its place, the open one goes to the top, a reload stays', async ({ page }) => {
  await seed(page);
  const tab = (name: string) =>
    page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name });
  await page.goto('/progress');
  await adviceShown(page);
  const progress = await scrollPage(page, 500);
  await tab('Berichte').tap();
  await expect(title(page)).toHaveText('Berichte');
  expect(await position(page)).toBe(0);
  await page.waitForTimeout(500);
  const reports = await scrollPage(page, 300);
  await watch(page);
  await tab('Fortschritt').tap();
  await expect(title(page)).toHaveText('Fortschritt');
  await page.waitForTimeout(600);
  expect(await seen(page, 'Fortschritt')).toEqual([progress]);
  await tab('Berichte').tap();
  await expect.poll(() => position(page)).toBe(reports);

  // Another period stays, only the position goes: the tab opens the usual one, as ever.
  const entries = await page.evaluate(() => history.length);
  await tab('Berichte').tap();
  await expect.poll(() => position(page)).toBe(0);
  expect(await page.evaluate(() => history.length)).toBe(entries);

  await tab('Fortschritt').tap();
  await expect.poll(() => position(page)).toBe(progress);
  await page.reload();
  await expect(page.getByText('Pro Woche', { exact: true })).toBeVisible();
  await expect.poll(() => position(page)).toBe(progress);
});

test('the diary: another day is left by its tab, today keeps its place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await seed(page);
  const tab = (name: string) =>
    page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name });
  await openSeeded(page, '/', page.getByText('Abendessen').first());
  await page.waitForTimeout(500);
  const y = await scrollPage(page, 250);
  expect(y).toBeGreaterThan(100);
  await tab('Mehr').tap();
  await expect(title(page)).toHaveText('Mehr');
  await tab('Tagebuch').tap();
  await expect.poll(() => position(page)).toBe(y);
  await tab('Tagebuch').tap();
  await expect.poll(() => position(page)).toBe(0);

  const day = await appDay(page, -2);
  await page.goto(`/?date=${day}`);
  await expect(page.getByText('Abendessen').first()).toBeVisible();
  await page.waitForTimeout(500);
  await scrollPage(page, 250);
  await tab('Tagebuch').tap();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => position(page)).toBe(0);
  await page.goBack();
  await expect.poll(() => position(page)).toBe(y);
});

test('the finger wins over the way back, and a swipe from the edge is no finger on the page', async ({
  page,
}) => {
  await seed(page);
  const y = await scrollPage(page, 800);
  await leave(page);
  // The swipe ends before the page changes, as on the iPhone.
  await iosSwipe(
    page,
    [2, 300],
    [
      [80, 302],
      [200, 304],
    ],
  );
  await page.goBack();
  await expect(title(page)).toHaveText('Meals');
  await expect.poll(() => position(page)).toBe(y);

  await leave(page);
  await holdDatabase(page, 1200);
  await page.goBack();
  await expect(title(page)).toHaveText('Meals');
  const f = await finger(page);
  await f.down(200, 300);
  await f.move(200, 340);
  await f.move(200, 400);
  // At rest before it lifts, or the page coasts on.
  await page.waitForTimeout(200);
  await f.move(200, 400);
  await f.up(200, 400);
  await page.waitForTimeout(200);
  const mine = await scrollPage(page, 120);
  await expect(page.getByText('Gericht 01')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  expect(await position(page)).toBe(mine);
});

test('a dialog leaves the page where it is', async ({ page }) => {
  await seed(page);
  await page.goto('/progress');
  await adviceShown(page);
  await page.waitForTimeout(500);
  const y = await scrollPage(page, 500);
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().tap();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await position(page)).toBe(y);

  // From the sheet of the tab bar to a page and back.
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Training eintragen' }).tap();
  await expect(page).toHaveURL(/\/exercise/);
  await expect.poll(() => position(page)).toBe(0);
  await page.goBack();
  await expect.poll(() => position(page)).toBe(y);
});
