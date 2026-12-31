import { expect, test, type Page } from '@playwright/test';
import { deskAccount, openDeskPage, sideNav } from './deskAccount';

/**
 * The assistant's button on a computer (`features/assistant`): carried with the mouse to either edge of the page, at any
 * height, put aside there. Its left edge is the left edge of the page, beside the navigation.
 */

test.use({ serviceWorkers: 'block' });

/** Gap between an edge of the page and the box of the round button: 16 px to what is seen, its ring reaches 5 px out. */
const GAP = 21;

const whole = (page: Page) => page.getByRole('button', { name: 'Assistent: sprechen' });
const tab = (page: Page) => page.getByRole('button', { name: 'Assistent ausklappen' });

async function start(page: Page) {
  // The E2E server runs without AI.
  await page.route('**/api/info', async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      json: { ...(await res.json()), assistantEnabled: true, voiceEnabled: false },
    });
  });
  await deskAccount(page, 7);
  await openDeskPage(page, '/overview');
  await expect(whole(page)).toBeVisible();
}

/** Where the button or its tab has come to rest. */
async function rest(page: Page) {
  await page.waitForTimeout(600);
  return (await page.locator('.ai-btn').boundingBox())!;
}

/** The width of the window without its scrollbar. */
const pageWidth = (page: Page) => page.evaluate(() => window.visualViewport!.width);

const navRight = async (page: Page) => {
  const box = (await sideNav(page).boundingBox())!;
  return box.x + box.width;
};

/** Carries it with the mouse from its middle to the point. */
async function carry(page: Page, x: number, y: number) {
  const box = await rest(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
}

/** A swipe from where it rests, `dx` to the side. */
async function swipe(page: Page, dx: number) {
  const box = await rest(page);
  await carry(page, box.x + box.width / 2 + dx, box.y + box.height / 2);
}

/** Whether the click at the middle of the tab's visible part reaches the button. */
const onTop = (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => !!document.elementFromPoint(x!, y!)?.closest('.ai-btn'), [x, y]);

test('carried to the left it stays beside the navigation, at its height, also after a reload', async ({
  page,
}) => {
  await start(page);
  const nav = await navRight(page);
  expect(nav).toBeGreaterThan(100);
  const first = await rest(page);
  expect(first.x + first.width).toBeCloseTo((await pageWidth(page)) - GAP, 0);

  // Dropped near the left edge of the page it comes to rest beside the navigation.
  await carry(page, nav + 120, 400);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');
  const left = await rest(page);
  expect(left.x).toBeCloseTo(nav + GAP, 0);
  expect(left.y + left.height / 2).toBeCloseTo(400, 0);
  await page.screenshot({ path: test.info().outputPath('left.png') });

  await page.reload();
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');
  expect(await rest(page)).toEqual(left);

  await carry(page, nav + 40, 180);
  const high = await rest(page);
  expect(high.x).toBeCloseTo(nav + GAP, 0);
  expect(high.y + high.height / 2).toBeCloseTo(180, 0);

  // The middle of the page decides the edge.
  await carry(page, (nav + 1440) / 2 + 40, 600);
  await expect(whole(page)).toHaveAttribute('data-edge', 'right');
  await carry(page, (nav + 1440) / 2 - 40, 600);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');

  // A lower window keeps the share of the height, not the pixels.
  await carry(page, nav + 40, 450);
  const at = await rest(page);
  await page.setViewportSize({ width: 1440, height: 700 });
  const lower = await rest(page);
  expect(lower.y).toBeLessThan(at.y - 40);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await rest(page)).toEqual(at);
});

test('put aside at both edges and out again', async ({ page }) => {
  await start(page);
  const nav = await navRight(page);

  await swipe(page, 40);
  await expect(tab(page)).toHaveAttribute('data-edge', 'right');
  const right = await rest(page);
  expect(right.x + right.width).toBeCloseTo(await pageWidth(page), 0);
  await tab(page).click();
  await expect(whole(page)).toBeVisible();

  await carry(page, nav + 60, 400);
  await swipe(page, -40);
  await expect(tab(page)).toHaveAttribute('data-edge', 'left');
  const aside = await rest(page);
  expect(aside.x).toBeCloseTo(nav, 0);
  expect(await onTop(page, nav + 7, aside.y + aside.height / 2)).toBe(true);
  expect(await onTop(page, nav - 3, aside.y + aside.height / 2)).toBe(false);
  await page.screenshot({ path: test.info().outputPath('aside-left.png') });

  await page.reload();
  await expect(tab(page)).toHaveAttribute('data-edge', 'left');
  expect(await rest(page)).toEqual(aside);
  await page.mouse.click(nav + 7, aside.y + aside.height / 2);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');

  // A pull brings it out too.
  await swipe(page, -40);
  await expect(tab(page)).toBeVisible();
  await swipe(page, 60);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');

  // Carried over the left edge from the other side, onto the navigation.
  await carry(page, 1300, 500);
  await carry(page, nav - 30, 500);
  await expect(tab(page)).toHaveAttribute('data-edge', 'left');
  expect((await rest(page)).x).toBeCloseTo(nav, 0);
});

test('the left edge follows the navigation that is folded or narrow', async ({ page }) => {
  await start(page);
  const wide = await navRight(page);
  await carry(page, wide + 40, 400);

  await page.getByRole('button', { name: 'Navigation einklappen' }).click();
  const folded = await navRight(page);
  expect(folded).toBeLessThan(wide - 100);
  expect((await rest(page)).x).toBeCloseTo(folded + GAP, 0);

  await swipe(page, -40);
  await expect(tab(page)).toBeVisible();
  expect((await rest(page)).x).toBeCloseTo(folded, 0);
  await page.getByRole('button', { name: 'Navigation ausklappen' }).click();
  expect((await rest(page)).x).toBeCloseTo(wide, 0);
  // A window too narrow for the names.
  await page.setViewportSize({ width: 1200, height: 900 });
  expect((await rest(page)).x).toBeCloseTo(folded, 0);
});

test('the small button, the text layer and the question stand at the left edge of the page', async ({
  page,
}) => {
  await page.route('**/api/assistant/turn', async (r) => {
    const body = r.request().postDataBuffer()!.toString('utf8');
    await r.fulfill({
      json: {
        turnId: /name="requestId"\r\n\r\n([^\r]*)/.exec(body)![1],
        transcript: 'Brot',
        ops: [],
        question: { text: 'Welches Brot?', options: ['Vollkorn', 'Toast'] },
        reply: null,
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
      },
    });
  });
  await start(page);
  const nav = await navRight(page);
  await carry(page, nav + 40, 600);
  const spot = await rest(page);

  // Without voice on the server a tap opens the keyboard.
  await whole(page).click();
  const field = page.getByLabel('Was möchtest du eintragen?');
  await expect(field).toBeFocused();
  await page.waitForTimeout(600);
  expect((await field.boundingBox())!.x).toBeGreaterThan(nav);
  const discard = (await page.getByRole('button', { name: 'Verwerfen' }).boundingBox())!;
  expect(discard.x).toBeGreaterThan(nav);
  const send = (await page.getByRole('button', { name: 'Senden' }).boundingBox())!;
  expect(send.x).toBeCloseTo(nav + GAP, 0);
  await page.screenshot({ path: test.info().outputPath('typing-left.png') });

  await field.fill('Brot');
  await field.press('Enter');
  const bubble = page.locator('.ai-bubble');
  await expect(bubble).toContainText('Welches Brot?');
  await page.waitForTimeout(600);
  const box = (await bubble.boundingBox())!;
  expect(box.x).toBeCloseTo(spot.x + spot.width + 5 + 8, 0);
  await page.screenshot({ path: test.info().outputPath('question-left.png') });
});
