import { expect, test, type Page } from '@playwright/test';
import {
  expectHeadStill,
  expectNoKeyboard,
  expectOnKeyboard,
  fakeKeyboard,
  framesOf,
  touch,
  watchFrames,
} from './keyboard';
import {
  choose,
  circle,
  entry,
  expectOrder,
  field,
  group,
  newList,
  register,
  row,
  send,
  shot,
  takeBack,
} from './shoppingPage';
import { smallTargets } from './tapTargets';

/** What was bought before, while typing (`EntryComposer suggest`), and entries that are on the list already. */

test.describe.configure({ mode: 'parallel', timeout: 120_000 });
test.use({ colorScheme: 'dark' });

const KEYBOARD = 335.67;
const LONG = `Mineralwasser ${'still, der Sechserpack aus dem Angebot, '.repeat(12)}`.slice(0, 490).trim();

const chips = (page: Page) => page.getByRole('group', { name: 'Vorschläge' }).getByRole('button');
const strip = (page: Page) => page.locator('[data-suggestions]');

/** A list whose entries were all bought and deleted, as after a week. */
async function lastWeek(page: Page, texts: string[]) {
  await newList(page, texts);
  for (const text of texts) await circle(page, text).tap();
  await expect(circle(page, texts.at(-1)!)).toBeChecked();
  await choose(page, 'Aktionen für die Liste', 'Alle abgehakten Einträge löschen');
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  // The field asks for what is known as the page opens.
  await page.reload();
  await expect(field(page)).toBeVisible();
}

test('suggestions: one row that never moves the footer, long texts cut, a tap goes on to the next line', async ({
  page,
}) => {
  await fakeKeyboard(page, KEYBOARD);
  await register(page);
  await lastWeek(page, ['Milch 3,5 %', 'Mandeln', 'Butter', LONG]);
  await expect(strip(page)).toHaveCount(0);
  await touch(page, field(page));
  await expectOnKeyboard(page, KEYBOARD);
  await expect(chips(page)).toHaveCount(3);
  await page.waitForTimeout(300);

  const before = (await framesOf(page)).at(-1)!.footTop!;
  await watchFrames(page);
  for (const letter of 'mix') await field(page).pressSequentially(letter);
  await expect(chips(page)).toHaveCount(0);
  await field(page).press('Backspace');
  await expect(chips(page)).toHaveCount(2);
  await field(page).press('Backspace');
  await expect(chips(page)).toHaveCount(3);
  await shot(page, 'suggestions');
  const seen = await framesOf(page);
  for (const s of seen) expect(Math.abs(s.footTop! - before)).toBeLessThanOrEqual(1);
  await expectHeadStill(page);
  // Three in one row, all of them on the screen, each for a finger.
  const boxes = await chips(page).evaluateAll((all) => all.map((b) => b.getBoundingClientRect().toJSON()));
  expect(new Set(boxes.map((b) => b.top)).size).toBe(1);
  for (const b of boxes) expect(b.left >= 0 && b.right <= page.viewportSize()!.width).toBe(true);
  expect(await smallTargets(page)).toEqual([]);
  // Only the long one is cut.
  const cut = await chips(page).evaluateAll((all) =>
    all.map((b) => b.firstElementChild!.scrollWidth > b.firstElementChild!.clientWidth),
  );
  expect(cut.filter(Boolean)).toHaveLength(1);

  await touch(page, chips(page).filter({ hasText: 'Milch' }));
  await expect(field(page)).toHaveValue('Milch 3,5 %\n');
  // The next line is empty: what is left of the others.
  await expect(chips(page)).toHaveCount(3);
  await expect(field(page)).toBeFocused();
  await expectOnKeyboard(page, KEYBOARD);
  await field(page).pressSequentially('min');
  await touch(page, chips(page).first());
  await expect(field(page)).toHaveValue(`Milch 3,5 %\n${LONG}\n`);
  await expect(chips(page).filter({ hasText: 'Mandeln' })).toBeVisible();
  await shot(page, 'long');
  await send(page);
  await expectNoKeyboard(page);
  await expect(strip(page)).toHaveCount(0);
  await expectOrder(page, ['Milch 3,5 %', LONG]);
  await takeBack(page, '2 Einträge hinzugefügt');
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
});

test('the row covers neither the last entry nor the arrow', async ({ page }) => {
  await fakeKeyboard(page, KEYBOARD);
  await register(page);
  const texts = Array.from({ length: 18 }, (_, i) => `Eintrag ${i + 1}`);
  await newList(page, texts);
  await circle(page, 'Eintrag 1').tap();
  await expect(circle(page, 'Eintrag 1')).toBeChecked();
  await page.reload();
  await touch(page, field(page));
  await expectOnKeyboard(page, KEYBOARD);
  await expect(strip(page)).toBeVisible();
  await page.evaluate(() => document.querySelector('[data-page-shell]')!.scrollTo(0, 1e6));
  const last = await row(page, 'Eintrag 18').evaluate((el) => el.getBoundingClientRect().bottom);
  expect(last).toBeLessThanOrEqual((await framesOf(page)).at(-1)!.footTop! + 1.5);
  await field(page).pressSequentially('Neu');
  await touch(page, page.getByRole('button', { name: 'Eintrag anlegen' }));
  await expectNoKeyboard(page);
  await expect(row(page, 'Neu')).toBeInViewport();
});

test('an entry that is there: shown and marked first, added when sent again; a ticked one is opened', async ({
  page,
}) => {
  await fakeKeyboard(page, KEYBOARD);
  await register(page);
  const many = Array.from({ length: 16 }, (_, i) => `Eintrag ${i + 1}`);
  await newList(page, ['Brot', ...many]);
  await group(page, 'Backwaren', ['Brot']);
  await page.getByRole('button', { name: 'Backwaren', exact: true }).tap();
  await expect(row(page, 'Brot')).toHaveCount(0);
  await touch(page, field(page));
  await expectOnKeyboard(page, KEYBOARD);
  await field(page).fill('brot\nKäse');
  await touch(page, page.getByRole('button', { name: 'Eintrag anlegen' }));
  await expect(field(page)).toHaveValue('brot');
  await expect(entry(page, 'Käse')).toHaveCount(1);
  // Out of its closed group, whole between head and field, over the keyboard.
  await expect
    .poll(async () => {
      const box = await row(page, 'Brot').evaluate((el) => el.getBoundingClientRect().toJSON());
      const s = (await framesOf(page)).at(-1)!;
      return box.top >= s.headBottom - 1 && box.bottom <= s.footTop! + 1.5;
    })
    .toBe(true);
  await expectOnKeyboard(page, KEYBOARD);
  await shot(page, 'twin');
  await page.waitForTimeout(600);
  await touch(page, page.getByRole('button', { name: 'Eintrag anlegen' }));
  await expectNoKeyboard(page);
  await expect(field(page)).toHaveValue('');
  await expect(entry(page, 'brot')).toBeVisible();

  await circle(page, 'Eintrag 2').tap();
  await expect(circle(page, 'Eintrag 2')).toBeChecked();
  await field(page).fill('eintrag 2');
  await send(page);
  await expect(circle(page, 'eintrag 2')).not.toBeChecked();
  await expect(entry(page, 'Eintrag 2')).toHaveCount(0);
  await expect(row(page, 'eintrag 2')).toBeInViewport();
});

test('without a network, with three thousand entries of former weeks, typing stays smooth', async ({
  page,
  context,
}) => {
  await register(page);
  await newList(page, ['Milch']);
  await circle(page, 'Milch').tap();
  await expect(circle(page, 'Milch')).toBeChecked();
  await context.setOffline(true);
  await page.evaluate(async () => {
    const name = (await indexedDB.databases()).map((d) => d.name!).find((n) => n.startsWith('ft-user-'))!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error!);
    });
    const listId = location.pathname.split('/').at(-1)!;
    const tx = db.transaction(['shoppingItems', 'shoppingChecks'], 'readwrite');
    for (let i = 0; i < 3000; i++) {
      const id = `00000000-0000-7000-8000-${String(i).padStart(12, '0')}`;
      const same = { deleted: true, updatedAt: 1 };
      const text = `${['Milch', 'Brot', 'Eier', 'Mandeln', 'Apfel'][i % 5]} ${i % 900}`;
      tx.objectStore('shoppingItems').put({
        ...{ id, listId, groupId: null, text, autoNamed: null, position: i + 5000, ...same },
      });
      tx.objectStore('shoppingChecks').put({
        ...{ id: `sc:${id}`, itemId: id, doneAt: 1, hiddenAt: null, deleted: false, updatedAt: 1 },
      });
    }
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await field(page).tap();
  await expect(chips(page)).toHaveCount(3);
  // The longest time a letter keeps the page busy, not what the machine draws.
  const longest = await field(page).evaluate(async (el: HTMLTextAreaElement) => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    let most = 0;
    for (const text of ['m', 'mi', 'mil', 'milc', 'milch', 'milch ', 'milch 4']) {
      const start = performance.now();
      set.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await Promise.resolve();
      most = Math.max(most, performance.now() - start);
      await new Promise((r) => requestAnimationFrame(r));
    }
    return most;
  });
  test.info().annotations.push({ type: 'longest letter', description: `${longest.toFixed(1)} ms` });
  await expect(chips(page).first()).toHaveText(/^Milch 4/);
  // Generous, for a busy machine; alone it takes a few milliseconds.
  expect(longest).toBeLessThan(100);
});
