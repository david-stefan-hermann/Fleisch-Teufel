import { expect, test, type Page } from '@playwright/test';
import { expectClosed, openGallery } from './gallery';

/**
 * The head cluster by touch (plan 2026-12-koepfe-ein-menue, H6): head icons stand one `--head-icon-pitch`
 * (36 px) apart and their 44 px high areas meet at their edge. A finger on the glyph of either icon, and a
 * finger 1 px to either side of their border, reaches the icon on that side: neither swallows the other's
 * tap. Measured on the full card head of the gallery ([syringe] [⋯]), both iPhone engines.
 */

/**
 * The element each tap reached: the label of the button the finger went down on (`pointerdown`: Radix opens
 * the menu on it and makes the page inert, so Chromium sends the click after it to the root).
 */
async function recordTaps(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __taps: string[] };
    w.__taps = [];
    document.addEventListener(
      'pointerdown',
      (e) => {
        const button = (e.target as Element | null)?.closest('button');
        w.__taps.push(button?.getAttribute('aria-label') ?? button?.textContent?.trim() ?? '');
      },
      true,
    );
  });
}

/** The taps so far: their number and the last one. */
const taps = (page: Page) =>
  page.evaluate(() => {
    const all = (window as unknown as { __taps: string[] }).__taps;
    return { n: all.length, last: all.at(-1) ?? null };
  });

test('neighbouring head icons take their own taps, also 1 px beside their border', async ({ page }) => {
  await openGallery(page);
  const bolus = page.getByRole('button', { name: 'Kartenkopf Bolus', exact: true });
  const menu = page.getByRole('button', { name: 'Kartenkopf Aktionen', exact: true });
  // High on the screen, below the page head: the menu has room below the card head and opens there. Lower down
  // it flips above (it keeps the tab bar and the safe area free), and a tap at the top edge would land on it.
  await bolus.evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -140);
  });
  const a = (await bolus.boundingBox())!;
  const b = (await menu.boundingBox())!;
  const glyphs = await page.evaluate(() =>
    ['Kartenkopf Bolus', 'Kartenkopf Aktionen'].map((name) => {
      const r = document.querySelector(`button[aria-label="${name}"] svg`)!.getBoundingClientRect();
      return { centre: (r.left + r.right) / 2, left: r.left, right: r.right };
    }),
  );
  // One pitch between the glyph centres, 16 px between two 20 px card glyphs; the boxes touch.
  expect(Math.round(glyphs[1]!.centre - glyphs[0]!.centre)).toBe(36);
  expect(Math.round(glyphs[1]!.left - glyphs[0]!.right)).toBe(16);
  expect(Math.round(a.width)).toBe(36);
  expect(Math.abs(b.x - (a.x + a.width))).toBeLessThan(0.5);

  await recordTaps(page);
  const y = a.y + a.height / 2;
  const border = a.x + a.width;
  const cases: [number, number, 'Kartenkopf Bolus' | 'Kartenkopf Aktionen'][] = [
    [glyphs[0]!.centre, y, 'Kartenkopf Bolus'],
    [border - 1, y, 'Kartenkopf Bolus'],
    // The top and bottom of the area (2 px beyond the 40 px box) still reach the icon. The menu is probed at
    // the top: it opens below on the finger going down, and WebKit's touch emulation has no implicit pointer
    // capture, so a lift at the bottom edge would land on the fresh menu (a real finger stays captured).
    [border - 1, a.y + a.height + 1.5, 'Kartenkopf Bolus'],
    [border + 1, y, 'Kartenkopf Aktionen'],
    [border + 1, a.y - 1.5, 'Kartenkopf Aktionen'],
    [glyphs[1]!.centre, y, 'Kartenkopf Aktionen'],
  ];
  for (const [x, ty, expected] of cases) {
    const before = (await taps(page)).n;
    await page.touchscreen.tap(x, ty);
    await expect
      .poll(() => taps(page), { message: `tap at ${x}, ${ty}` })
      .toEqual({ n: before + 1, last: expected });
    if (expected === 'Kartenkopf Aktionen') {
      const content = page.locator('[data-slot=dropdown-menu-content]');
      await expect(content).toBeVisible();
      await page.keyboard.press('Escape');
      await expectClosed(content);
    }
  }
});
