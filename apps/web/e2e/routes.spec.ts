import { expect, type Page } from '@playwright/test';
import { DIALOGS, ROUTES, type DialogName } from './routeList';
import { DIALOG_CASES, inViewport, test, visit, type Theme } from './routeRun';
import { rowEndViolations } from './rowEnds';
import { contrastViolations, headOverlapViolations, smallTargets } from './tapTargets';

/**
 * The route run (plan 2026-12-designsystem-umstellung, section 7): every route of the router with the
 * seeded account and every listed dialog, in light and dark: no console errors, every control 44 px to
 * hit, text in contrast (axe), the end signs of the rows of a card on one line (`rowEnds.ts`), card
 * heads whose title, meta and icons never lie on each other (`headOverlapViolations`), no big `EmptyState` with an icon inside a card (rule 7 of section 7: lint cannot see it), nothing wider than the
 * screen. Runs on Chromium and WebKit (iPhone profiles).
 */

async function problems(page: Page, theme: Theme, within?: string): Promise<string[]> {
  const out: string[] = [];
  for (const t of await smallTargets(page, within)) out.push(`${theme} small target: ${t}`);
  for (const c of await contrastViolations(page, within)) out.push(`${theme} contrast: ${c}`);
  for (const r of await rowEndViolations(page, within)) out.push(`${theme} ${r}`);
  for (const h of await headOverlapViolations(page, within)) out.push(`${theme} ${h}`);
  const layout = await page.evaluate(() => ({
    emptyInCard: [...document.querySelectorAll('section [data-empty-state]')]
      .filter((e) => e.querySelector('svg'))
      .map((e) => e.textContent?.trim().slice(0, 40) ?? ''),
    // The page title stays inside its header row: a long name wraps to two lines at most and is never
    // cut at top and bottom (bug of 2026-12-20: three lines in the 56 px row of a logged meal's page).
    title: [...document.querySelectorAll('header h1')].flatMap((h) => {
      const r = h.getBoundingClientRect();
      const row = h.parentElement!.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(h).lineHeight);
      const lines = Math.round(r.height / line);
      return r.top < row.top - 0.5 || r.bottom > row.bottom + 0.5 || lines > 2
        ? [
            `"${h.textContent?.trim().slice(0, 40)}" ${lines} lines, ${r.top}..${r.bottom} in ${row.top}..${row.bottom}`,
          ]
        : [];
    }),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    // No scrollbar anywhere (plan 2026-12-tagebuch-koepfe, point 6): the global rule reaches the page.
    scrollbar: CSS.supports('scrollbar-width', 'none')
      ? getComputedStyle(document.documentElement).scrollbarWidth
      : 'none',
  }));
  if (layout.scrollbar !== 'none') out.push(`${theme} the page draws a scrollbar: ${layout.scrollbar}`);
  for (const t of layout.title) out.push(`${theme} page title cut: ${t}`);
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
