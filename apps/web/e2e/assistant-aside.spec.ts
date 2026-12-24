import { expect, test, type Page } from '@playwright/test';
import { finger, middle } from './finger';
import { circle, field, newList, register, shot } from './shoppingPage';

/**
 * The assistant put aside (`features/assistant/aside.ts`): a tab at the edge, by a swipe or by the page of a shopping list,
 * never lost, and never in the way of the circles.
 */

// In WebKit a request of a page the service worker controls goes past `page.route`.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

const tab = (page: Page) => page.getByRole('button', { name: 'Assistent ausklappen' });
const whole = (page: Page) => page.getByRole('button', { name: 'Assistent: sprechen' });

async function start(page: Page) {
  // The E2E server runs without AI.
  await page.route('**/api/info', async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      json: { ...(await res.json()), assistantEnabled: true, voiceEnabled: false },
    });
  });
  await register(page);
}

/** Where it has come to rest. */
async function rest(page: Page) {
  await page.waitForTimeout(700);
  return (await page.locator('.ai-btn').boundingBox())!;
}

/** Pulls it from its middle with a finger (WebKit: the mouse, whose events are the same there). */
async function pull(page: Page, dx: number, dy = 0) {
  await rest(page);
  const { x, y } = await middle(page.locator('.ai-btn'));
  const steps = 8;
  const to = (i: number) => [x + (dx * i) / steps, y + (dy * i) / steps] as const;
  if (test.info().project.name.startsWith('chromium')) {
    const f = await finger(page);
    await f.down(x, y);
    for (let i = 1; i <= steps; i++) await f.move(...to(i));
    await f.up(...to(steps));
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(...to(steps), { steps });
    await page.mouse.up();
  }
}

test('a swipe puts it aside at its height, a tap and a pull bring it out, at both edges', async ({
  page,
}) => {
  await start(page);
  await page.goto('/');
  await expect(whole(page)).toBeVisible();
  const before = await rest(page);
  await pull(page, 32);
  await expect(tab(page)).toBeVisible();
  const aside = await rest(page);
  expect(aside.x + aside.width).toBeCloseTo(390, 0);
  expect(aside.y + aside.height / 2).toBeCloseTo(before.y + before.height / 2, 0);
  expect(aside.height).toBeGreaterThanOrEqual(44);
  expect((await page.locator('.ai-tab').boundingBox())!.width).toBeLessThanOrEqual(16);
  await shot(page, 'aside-diary');
  // The person's own choice: on every page, also after a start.
  await page.goto('/more');
  await expect(tab(page)).toBeVisible();
  await shot(page, 'aside-more');
  await tab(page).tap();
  await expect(whole(page)).toBeVisible();
  expect(await rest(page)).toEqual(before);
  await pull(page, 32);
  await expect(tab(page)).toBeVisible();
  await pull(page, -40);
  await expect(whole(page)).toBeVisible();

  // Along its edge the tab only changes its height; carried across it stays whole at the other edge.
  await pull(page, 32);
  await rest(page);
  await pull(page, 0, -200);
  await expect(tab(page)).toBeVisible();
  expect((await rest(page)).y).toBeLessThan(aside.y - 150);
  await tab(page).tap();
  await pull(page, -300);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');
  await pull(page, -32);
  await expect(tab(page)).toHaveAttribute('data-edge', 'left');
  expect((await rest(page)).x).toBe(0);
  await shot(page, 'aside-left');
  await pull(page, 40);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');

  // Without a finger.
  await page.getByRole('button', { name: 'Assistent einklappen' }).focus();
  await page.keyboard.press('Enter');
  await expect(tab(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(whole(page)).toBeFocused();
});

test('a shopping list puts it aside, opened there it stays for the visit, the circles keep their taps', async ({
  page,
}) => {
  await start(page);
  const texts = Array.from({ length: 16 }, (_, i) => `Eintrag ${i + 1}`);
  await newList(page, texts);
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  await expect(tab(page)).toBeVisible();
  await rest(page);
  await shot(page, 'aside-list');
  const scroll = (by: number) =>
    page.evaluate((by) => {
      document.querySelector('[data-page-shell]')!.scrollTop += by;
    }, by);
  await scroll(-1e6);
  // Every circle on the screen takes a finger 14 px beside its middle, towards the edge.
  for (const by of [0, 20, 20]) {
    await scroll(by);
    await rest(page);
    const taken = await page.evaluate(() => {
      const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect().top;
      const head = document.querySelector('[data-page-head]')!.getBoundingClientRect().bottom;
      return [...document.querySelectorAll('main [role=checkbox]')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        const y = r.top + r.height / 2;
        if (y < head || y > foot) return [];
        const hit = document.elementFromPoint(r.left + r.width / 2 + 11, y);
        return el.contains(hit) ? [] : [el.getAttribute('aria-label')];
      });
    });
    expect(taken).toEqual([]);
  }
  await circle(page, 'Eintrag 8').tap();
  await expect(circle(page, 'Eintrag 8')).toBeChecked();

  await tab(page).tap();
  await expect(whole(page)).toBeVisible();
  await scroll(200);
  await rest(page);
  await expect(whole(page)).toBeVisible();
  await expect(whole(page)).toHaveAttribute('data-edge', 'right');
  await shot(page, 'opened-list');
  // Gone while typing, back as it was.
  await field(page).tap();
  await expect(page.locator('.ai-btn')).toHaveCount(0);
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  await expect(whole(page)).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page).toHaveURL(/\/shopping$/);
  await expect(whole(page)).toBeVisible();
  await page.getByRole('link', { name: /offen/ }).tap();
  await expect(tab(page)).toBeVisible();

  // An utterance shows the whole button also here, and afterwards the tab again.
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(whole(page)).toBeVisible();
  await whole(page).tap();
  await expect(page.getByLabel('Was möchtest du eintragen?')).toBeVisible();
  await page.getByRole('button', { name: 'Verwerfen' }).tap();
  await expect(whole(page)).toBeVisible();
});

for (const size of ['small', 'large'])
  test(`figures and the size "${size}": the same tab`, async ({ page }) => {
    await start(page);
    await page.evaluate((size) => {
      localStorage.setItem('ft.assistant.skin', 'teufelchen');
      localStorage.setItem('ft.assistant.size', size);
      localStorage.setItem('ft.assistant.aside', '1');
    }, size);
    await page.goto('/more');
    await expect(tab(page)).toBeVisible();
    const box = await rest(page);
    expect(box.x + box.width).toBeCloseTo(390, 0);
    expect(box.height).toBeCloseTo(64, 0);
    await pull(page, -60);
    await expect(whole(page)).toBeVisible();
    await shot(page, `figure-${size}`);
    await pull(page, 32);
    await expect(tab(page)).toBeVisible();
  });
