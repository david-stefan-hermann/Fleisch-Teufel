import { DIALOGS, ROUTES, type DialogName } from './routeList';
import { DIALOG_CASES, inViewport, test, visit } from './routeRun';

/**
 * Screenshots of every route and dialog of the route run, light and dark, for a before/after
 * comparison (plan 2026-12-designsystem-umstellung, sections 7 and 9). Only with `SCREENS=1`, never in
 * CI: `SCREENS=1 npx playwright test route-screens --project=chromium-iphone` writes
 * `test-results/screens/<name>-<light|dark>.png` (full page; dialogs as the screen shows them).
 */

test.skip(!process.env.SCREENS || !!process.env.CI, 'screenshots only with SCREENS=1');

const OUT = 'test-results/screens';
const fileName = (name: string, theme: string) => `${OUT}/${name.replace(/[^a-z0-9-]+/gi, '_')}-${theme}.png`;

for (const route of ROUTES) {
  test(`screens ${route.name}`, async ({ account }) => {
    const { page, refs } = account;
    await inViewport(page, route.viewport, async () => {
      for (const theme of ['light', 'dark'] as const) {
        await visit(page, route.url(refs), theme);
        await page.screenshot({ path: fileName(route.name, theme), fullPage: true, animations: 'disabled' });
      }
    });
  });
}

for (const name of DIALOGS) {
  test(`screens dialog ${name}`, async ({ account }) => {
    const dialog = DIALOG_CASES.find((d) => d.name === (name as DialogName))!;
    const { page, refs } = account;
    for (const theme of ['light', 'dark'] as const) {
      await visit(page, dialog.url(refs), theme);
      await dialog.open(page);
      await page.screenshot({ path: fileName(`dialog-${name}`, theme), animations: 'disabled' });
      await page.keyboard.press('Escape');
    }
  });
}
