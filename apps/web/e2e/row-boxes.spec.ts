import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './routeRun';
import { smallTargets } from './tapTargets';

/**
 * Rows that mean the same are the same box (bugs of 2026-12-20), with the seeded account in both engines:
 *
 * - The lists of own things under "Mehr": a row of `/meals` and `/trainings` (a 48 px `SavedPicture` in
 *   front) is as high as a row of `/custom-foods` (text only), and its text sits at the same place.
 * - The rows of the diary cards (food entry, meal group, single training, training package, steps) are
 *   one height (`diaryRowClass`, 64 px), their text block and their picture centred: the space above
 *   and below differs by at most 1 px.
 * - The parts toggle of a diary group row ("N Zutaten ⌄" of a meal group, "N Aktivitäten ⌄" of a
 *   package): 21 px around the middle of its words hit it, closed and open, and a tap there opens and
 *   closes it; the tap target check runs in the open state too.
 */

/** Height of the first row of a list page and where its text block sits in it. */
async function firstRow(page: Page, url: string) {
  await page.goto(url);
  const row = page.locator('main ul[role=list] > li').first();
  await expect(row).toBeVisible();
  return row.evaluate((li) => {
    const r = li.getBoundingClientRect();
    const title = li.querySelector('[data-row-title]')!.getBoundingClientRect();
    return { height: Math.round(r.height), titleTop: Math.round(title.top - r.top) };
  });
}

test('rows of own foods, own sports, meals and trainings are one box', async ({ account }) => {
  const { page } = account;
  const foods = await firstRow(page, '/custom-foods');
  const sports = await firstRow(page, '/custom-sports');
  const meals = await firstRow(page, '/meals');
  const trainings = await firstRow(page, '/trainings');
  expect(foods.height).toBe(56);
  // One line of text (no subtitle), so only the height is the same.
  expect(sports.height).toBe(foods.height);
  expect(meals).toEqual(foods);
  expect(trainings).toEqual(foods);
});

/**
 * A flush list that is the first thing of a page starts at the head's line (the first row brings its own space,
 * `Page` adds none); a heading or an empty state in front keeps the page's top space.
 */
test('the first row of a flush list starts at the line of the sticky head', async ({ account }) => {
  const { page, refs } = account;
  const gap = async (url: string) => {
    await page.goto(url);
    const row = page.locator('main ul[role=list] > li').first();
    await expect(row).toBeVisible();
    return page.evaluate(() => {
      const head = document.querySelector('header')!.getBoundingClientRect().bottom;
      const li = document.querySelector('main ul[role=list] > li')!;
      return Math.round(li.getBoundingClientRect().top - head);
    });
  };
  for (const url of [
    '/meals',
    '/trainings',
    '/custom-foods',
    '/custom-sports',
    `/add?date=${refs.today}&meal=1`,
    `/add?date=${refs.today}&meal=1&tab=recent`,
    `/add?date=${refs.today}&meal=1&q=Apfel`,
    `/exercise?date=${refs.today}`,
  ])
    expect(await gap(url), url).toBe(0);
  // "Eigene": a disclosure and a heading come first, the page's space stays.
  expect(await gap(`/add?date=${refs.today}&meal=1&tab=mine`)).toBeGreaterThan(16);
});

/** The gallery holds both kinds side by side: a suggestion with a photo is as high as one without. */
test('suggestion tiles with and without a picture are one height', async ({ account }) => {
  const { page } = account;
  await page.goto('/design');
  const tiles = page.locator('ul.suggestion-row button');
  await expect(tiles.first()).toBeAttached();
  const boxes = await tiles.evaluateAll((list) =>
    list.map((el) => {
      const r = el.getBoundingClientRect();
      const p = el.querySelector('img')?.getBoundingClientRect();
      return {
        height: r.height,
        picture: p ? [p.width, p.height, Math.round(p.top - r.top), Math.round(r.bottom - p.bottom)] : null,
      };
    }),
  );
  expect(boxes.map((b) => b.height)).toEqual(boxes.map(() => 44));
  expect(boxes.some((b) => !b.picture)).toBe(true);
  const pictures = boxes.flatMap((b) => (b.picture ? [b.picture] : []));
  expect(pictures.length).toBeGreaterThan(1);
  for (const p of pictures) expect(p).toEqual([32, 32, 6, 6]);
});

/** Whether the toggle takes a finger at its words' middle and 21 px above, below, left and right of it. */
async function takesAround(toggle: Locator) {
  return toggle.evaluate((el) => {
    // In the middle of the screen, away from the sticky header with the week strip.
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const [cx, cy] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const points: [number, number][] = [
      [cx, cy],
      [cx, cy - 21],
      [cx, cy + 21],
      [Math.max(r.left + 1, cx - 21), cy],
      [cx + 21, cy],
    ];
    return points
      .filter(([x, y]) => !el.contains(document.elementFromPoint(x, y)))
      .map(([x, y]) => `${x},${y}`);
  });
}

for (const [what, name] of [
  ['meal group', /^\d+ Zutaten von Quark-Bowl/],
  ['training package', /^\d+ Aktivitäten .* von Oberkörper/],
] as const) {
  test(`the parts toggle of a ${what}: 21 px around its words, open and closed, by touch`, async ({
    account,
  }) => {
    const { page } = account;
    await page.goto('/');
    const toggle = page.getByRole('button', { name });
    await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    for (const expanded of ['true', 'false']) {
      expect(await takesAround(toggle)).toEqual([]);
      // A finger a little above the words (where a fingertip on the iPhone lands) toggles it.
      await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const box = (await toggle.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 - 12);
      await expect(toggle).toHaveAttribute('aria-expanded', expanded);
      await expect(page).toHaveURL(/\/(\?.*)?$/);
      if (expanded === 'true') {
        expect(await takesAround(toggle)).toEqual([]);
        expect(await smallTargets(page, 'main')).toEqual([]);
      }
    }
  });
}

/** Every row of the diary cards: its height, the kind, and the space above and below its text block and picture. */
async function diaryRows(page: Page) {
  return page.locator('main section li[data-row]').evaluateAll((lis) =>
    lis.map((li) => {
      // The row without the hairline between rows (`divide-y` draws it as the border of the `li`).
      const box = li.getBoundingClientRect();
      const css = getComputedStyle(li);
      const top = box.top + parseFloat(css.borderTopWidth);
      const r = { top, bottom: box.bottom - parseFloat(css.borderBottomWidth), height: 0 };
      r.height = r.bottom - r.top;
      const text = li.querySelector('[data-row-title]')!.parentElement!.getBoundingClientRect();
      // The picture or sign before the text: the first part of the row when it is not the text block.
      const first = li.querySelector('.min-h-16')?.firstElementChild;
      const pic =
        first && !first.querySelector('[data-row-title]') ? first.getBoundingClientRect() : undefined;
      const name = li.querySelector('[data-row-title]')!.textContent!.trim();
      const kind = li.querySelector('[aria-expanded]')
        ? 'group'
        : li.querySelector('a[href^="/steps/"]')
          ? 'steps'
          : li.querySelector('a[href^="/exercise-entry/"]')
            ? 'training'
            : 'entry';
      const gaps = (b: { top: number; bottom: number }) => ({
        above: Math.round((b.top - r.top) * 10) / 10,
        below: Math.round((r.bottom - b.bottom) * 10) / 10,
      });
      return {
        name,
        kind,
        height: Math.round(r.height),
        text: gaps(text),
        pic: pic && pic.height > 0 ? gaps(pic) : null,
      };
    }),
  );
}

test('the rows of both diary cards are one height, their content centred', async ({ account }) => {
  const { page } = account;
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^\d+ Zutaten von Quark-Bowl/ })).toBeVisible();
  await expect(page.locator('main section li[data-row] a[href^="/steps/"]')).toBeVisible();
  const rows = await diaryRows(page);
  // All five kinds are there (the seed: entries, the bowl, the run, the package, steps).
  expect(new Set(rows.map((r) => r.kind))).toEqual(new Set(['entry', 'group', 'training', 'steps']));
  expect(rows.filter((r) => r.kind === 'group').length).toBeGreaterThanOrEqual(2);
  for (const row of rows) {
    expect(row.height, row.name).toBe(64);
    expect(
      Math.abs(row.text.above - row.text.below),
      `${row.name}: text ${JSON.stringify(row.text)}`,
    ).toBeLessThanOrEqual(1);
    if (row.pic) {
      expect(
        Math.abs(row.pic.above - row.pic.below),
        `${row.name}: picture ${JSON.stringify(row.pic)}`,
      ).toBeLessThanOrEqual(1);
      expect(row.pic.above, row.name).toBeGreaterThanOrEqual(7.5);
    }
  }
  // The tallest kind (a food entry with kcal, macro line and bar) keeps 8 px above and below its right column.
  const entry = page
    .locator('main section li[data-row]')
    .filter({ has: page.locator('a[href^="/entry/"]') })
    .first();
  const column = await entry.evaluate((li) => {
    const link = li.querySelector('a[href^="/entry/"]')!;
    const r = link.getBoundingClientRect();
    const c = link.lastElementChild!.getBoundingClientRect();
    return { above: c.top - r.top, below: r.bottom - c.bottom };
  });
  expect(column.above).toBeGreaterThanOrEqual(7.5);
  expect(column.below).toBeGreaterThanOrEqual(7.5);
  expect(Math.abs(column.above - column.below)).toBeLessThanOrEqual(1);
});
