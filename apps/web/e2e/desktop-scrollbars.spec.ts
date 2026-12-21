import { expect, test, type Page } from '@playwright/test';
import { openGallery } from './gallery';
import { animationsDone } from './tapTargets';

/**
 * No scrollbar anywhere (plan 2026-12-tagebuch-koepfe, point 6): on a computer, where a classic bar
 * takes room, the long gallery page and every scrolling box in it and in an open dialog draw none.
 * The one global rule of `index.css` does it (`test/scrollbars.test.ts`).
 */

/** Every scrolling box (and the page) whose bar takes room: `label: width x height` of the bar. */
async function barsIn(page: Page, within?: string): Promise<string[]> {
  return page.evaluate((root) => {
    const out: string[] = [];
    if (!root && window.innerWidth !== document.documentElement.clientWidth)
      out.push(`page: ${window.innerWidth - document.documentElement.clientWidth} px`);
    const scope = (root && document.querySelector(root)) || document.body;
    for (const el of [scope, ...scope.querySelectorAll('*')]) {
      if (!(el instanceof HTMLElement)) continue;
      const s = getComputedStyle(el);
      if (!/(auto|scroll)/.test(s.overflowX + s.overflowY)) continue;
      const bw = parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth);
      const bh = parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth);
      const x = Math.round(el.offsetWidth - el.clientWidth - bw);
      const y = Math.round(el.offsetHeight - el.clientHeight - bh);
      if (x > 0 || y > 0)
        out.push(`${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 40)}: ${x} x ${y}`);
    }
    return out;
  }, within ?? null);
}

test('no scrollbar on the page, in its scrolling boxes and in a dialog', async ({ page }) => {
  await openGallery(page);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth)).toBe('none');
  // The gallery is far longer than the window: the page scrolls without a bar.
  expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);
  expect(await barsIn(page)).toEqual([]);

  // A low window makes the dialog's body scroll.
  await page.setViewportSize({ width: 1440, height: 320 });
  await page.getByRole('button', { name: 'Als Meal speichern', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await animationsDone(page, '[role=dialog]');
  const body = dialog.locator('[data-slot=dialog-body]');
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await barsIn(page, '[role=dialog]')).toEqual([]);
});
