import { expect, type Page } from '@playwright/test';
import { DIALOGS, ROUTES, type DialogName } from './routeList';
import { DIALOG_CASES, inViewport, test, visit, type Theme } from './routeRun';
import { rowEndViolations } from './rowEnds';
import { contrastViolations, smallTargets } from './tapTargets';

/**
 * The route run (plan 2026-12-designsystem-umstellung, section 7): every route of the router with the
 * seeded account and every listed dialog, in light and dark: no console errors, every control 44 px to
 * hit, text in contrast (axe), the end signs of the rows of a card on one line (`rowEnds.ts`), no big `EmptyState` with an icon inside a card (rule 7 of section 7: lint cannot see it), nothing wider than the
 * screen. Runs on Chromium and WebKit (iPhone profiles).
 */

async function problems(page: Page, theme: Theme, within?: string): Promise<string[]> {
  const out: string[] = [];
  for (const t of await smallTargets(page, within)) out.push(`${theme} small target: ${t}`);
  for (const c of await contrastViolations(page, within)) out.push(`${theme} contrast: ${c}`);
  for (const r of await rowEndViolations(page, within)) out.push(`${theme} ${r}`);
  const layout = await page.evaluate(() => ({
    emptyInCard: [...document.querySelectorAll('section [data-empty-state]')]
      .filter((e) => e.querySelector('svg'))
      .map((e) => e.textContent?.trim().slice(0, 40) ?? ''),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  for (const e of layout.emptyInCard) out.push(`${theme} EmptyState with icon in a section: "${e}"`);
  if (layout.scrollWidth > layout.innerWidth)
    out.push(`${theme} wider than the screen: ${layout.scrollWidth} > ${layout.innerWidth}`);
  return out;
}

for (const route of ROUTES) {
  test(`route ${route.name}`, async ({ account }) => {
    const { page, refs } = account;
    account.takeErrors();
    const found: string[] = [];
    await inViewport(page, route.viewport, async () => {
      for (const theme of ['light', 'dark'] as const) {
        await visit(page, route.url(refs), theme);
        found.push(...(await problems(page, theme)));
      }
    });
    found.push(...account.takeErrors());
    expect(found).toEqual([]);
  });
}

// The one route of the router that shows only signed out: its own fresh page (no account), both of
// its forms (sign in, new account).
test('route login (signed out)', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    const text = m.text();
    // Signed out, the session check answers 401 by design; the browser logs that as a failed load.
    if (text.includes('"interactive-widget" not recognized') || /\b401\b/.test(text)) return;
    if (m.type() === 'error') errors.push(`console: ${text}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  // `visit` writes the theme into localStorage, which needs the app's origin first.
  await page.goto('/login');
  const found: string[] = [];
  for (const theme of ['light', 'dark'] as const) {
    await visit(page, '/login', theme);
    await expect(page.getByRole('button', { name: 'Anmelden', exact: true })).toBeVisible();
    found.push(...(await problems(page, theme)));
    const register = page.getByRole('button', { name: 'Neues Konto erstellen' });
    if (await register.isVisible()) {
      await register.click();
      await expect(page.getByRole('button', { name: 'Konto erstellen', exact: true })).toBeVisible();
      found.push(...(await problems(page, theme)).map((p) => `register: ${p}`));
    }
  }
  found.push(...errors);
  expect(found).toEqual([]);
});

for (const name of DIALOGS) {
  test(`dialog ${name}`, async ({ account }) => {
    const dialog = DIALOG_CASES.find((d) => d.name === (name as DialogName))!;
    const { page, refs } = account;
    account.takeErrors();
    const found: string[] = [];
    for (const theme of ['light', 'dark'] as const) {
      await visit(page, dialog.url(refs), theme);
      const within = await dialog.open(page);
      found.push(...(await problems(page, theme, within)));
      await page.keyboard.press('Escape');
    }
    found.push(...account.takeErrors());
    expect(found).toEqual([]);
  });
}
