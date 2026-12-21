import { expect, test as base, type Browser, type Page, type WorkerInfo } from '@playwright/test';
import type { DialogName, SeedRefs } from './routeList';
import { seedRoutes } from './routeSeed';
import { mealHeadLink } from './mealName';
import { animationsDone, networkQuiet } from './tapTargets';

/**
 * The account and page the route run (`routes.spec.ts`) and the screenshots (`route-screens.spec.ts`)
 * share: one seeded account per worker, one page that visits route after route (a fresh context per
 * route would pull everything again). A test that fails unexpectedly restarts the worker, which builds
 * a new account.
 */

export type Theme = 'light' | 'dark';

export interface RouteAccount {
  page: Page;
  refs: SeedRefs;
  /** Console errors and uncaught exceptions since the last `takeErrors`. */
  takeErrors: () => string[];
}

async function newAccount(browser: Browser, workerInfo: WorkerInfo): Promise<RouteAccount> {
  const use = workerInfo.project.use;
  const context = await browser.newContext({
    baseURL: use.baseURL,
    locale: use.locale,
    timezoneId: use.timezoneId,
    viewport: use.viewport,
    userAgent: use.userAgent,
    deviceScaleFactor: use.deviceScaleFactor,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
  });
  await context.addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    if (!localStorage.getItem('ft.theme')) localStorage.setItem('ft.theme', 'light');
  });
  const page = await context.newPage();
  // A control or page that does not come shows as its own error after 20 s, never as a test that
  // runs into the 60 s timeout with the page closed under it.
  page.setDefaultTimeout(20_000);
  let errors: string[] = [];
  page.on('console', (m) => {
    // WebKit reports the viewport key `interactive-widget` (Chromium's keyboard mode) as an error on
    // every load; iOS ignores it the same way, so it is no finding.
    if (m.type() === 'error' && !m.text().includes('"interactive-widget" not recognized'))
      errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`routes-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  const refs = await seedRoutes(page);
  // The next start pulls the seed: the diary shows it.
  await expect(async () => {
    await page.goto('/');
    await expect(page.getByText('Quark-Bowl').first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  errors = [];
  return {
    page,
    refs,
    takeErrors: () => {
      const out = errors;
      errors = [];
      return out;
    },
  };
}

export const test = base.extend<object, { account: RouteAccount }>({
  account: [
    async ({ browser }, use, workerInfo) => {
      const account = await newAccount(browser, workerInfo);
      await use(account);
      await account.page.context().close();
    },
    { scope: 'worker', timeout: 120_000 },
  ],
});

/**
 * Runs `fn` with the page at `viewport` (a route made for a computer, `RouteCase.viewport`) and gives the
 * page its former size back afterwards: the worker's routes share one page.
 */
export async function inViewport(
  page: Page,
  viewport: { width: number; height: number } | undefined,
  fn: () => Promise<void>,
) {
  const before = page.viewportSize();
  if (!viewport || !before) return fn();
  await page.setViewportSize(viewport);
  try {
    await fn();
  } finally {
    await page.setViewportSize(before);
  }
}

/** Opens `url` in `theme` and waits until the page has settled (data, lazy parts, animations). */
export async function visit(page: Page, url: string, theme: Theme) {
  await page.evaluate((t) => localStorage.setItem('ft.theme', t), theme);
  await page.goto(url);
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`));
  await settle(page);
}

/**
 * Network quiet, the page rendered (a page that returns `null` while its queries load would be checked
 * and photographed blank), skeletons gone (where a page keeps one, after 8 s anyway), finite animations
 * done. Rendered means a visible `main` (`Page` and the login page have one) or page heading.
 */
export async function settle(page: Page) {
  await networkQuiet(page);
  await expect(
    page.locator('main, h1').filter({ visible: true }).first(),
    `${page.url()} rendered no main content or heading`,
  ).toBeVisible({ timeout: 10_000 });
  await networkQuiet(page);
  await expect(page.locator('[data-slot=skeleton]'))
    .toHaveCount(0, { timeout: 8_000 })
    .catch(() => {});
  await animationsDone(page);
}

export interface DialogCase {
  name: DialogName;
  /** The route it opens on. */
  url: (s: SeedRefs) => string;
  /** Opens it; returns the selector of the open layer (checks run inside it). */
  open: (page: Page) => Promise<string>;
}

const openDialog = async (page: Page, name?: string) => {
  const dialog = name ? page.getByRole('dialog', { name }) : page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await settle(page);
  return '[role=dialog]';
};

const openMenu = async (page: Page) => {
  await expect(page.getByRole('menu')).toBeVisible();
  await settle(page);
  return '[role=menu]';
};

export const DIALOG_CASES: DialogCase[] = [
  {
    name: 'plus-sheet',
    url: () => '/',
    open: async (page) => {
      await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
      return openDialog(page, 'Eintragen');
    },
  },
  {
    name: 'weight-new',
    url: () => '/progress',
    open: async (page) => {
      await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
      return openDialog(page, 'Gewicht eintragen');
    },
  },
  {
    name: 'weight-edit',
    url: () => '/progress',
    open: async (page) => {
      // A weight row, not a legend entry of the chart (those toggle a series: `aria-pressed`).
      await page
        .getByRole('button', { name: /kg/ })
        .and(page.locator(':not([aria-pressed])'))
        .first()
        .click();
      return openDialog(page, 'Gewicht ändern');
    },
  },
  {
    name: 'creatine-phase',
    url: () => '/settings/creatine',
    open: async (page) => {
      await page.getByRole('button', { name: /^Ladephase/ }).click();
      return openDialog(page, 'Kreatin-Phase');
    },
  },
  {
    name: 'meal-time',
    url: () => '/',
    open: async (page) => {
      // The night question after the time picker: only a time before the day's start opens a dialog.
      const field = page.getByLabel(/^Frühstück um .*, Uhrzeit ändern$/);
      await field.fill('01:00');
      await field.blur();
      return openDialog(page, 'Frühstück um 01:00');
    },
  },
  {
    name: 'share-day',
    url: () => '/',
    open: async (page) => {
      // An item of the diary head's one ⋯ (plan 2026-12-koepfe-ein-menue, H1).
      await page.getByRole('button', { name: 'Aktionen für den Tag' }).click();
      await page.getByRole('menuitem', { name: 'Tag teilen' }).click();
      return openDialog(page, 'Tag teilen');
    },
  },
  {
    name: 'own-portion',
    url: (s) => `/food/${s.ownFoodId}?date=${s.today}&meal=1`,
    open: async (page) => {
      await page.getByRole('button', { name: 'Eigene Portion' }).click();
      return openDialog(page, 'Eigene Portion');
    },
  },
  {
    name: 'save-as-meal',
    url: () => '/',
    open: async (page) => {
      await page.getByRole('button', { name: 'Aktionen für Frühstück' }).click();
      await page.getByRole('menuitem', { name: 'Als Meal speichern' }).click();
      return openDialog(page, 'Als Meal speichern');
    },
  },
  {
    name: 'change-password',
    url: () => '/settings/account',
    // The row "Passwort ändern" (an ItemRow button) opens the dialog of the same name (V4).
    open: async (page) => {
      await page.getByRole('button', { name: 'Passwort ändern' }).click({ timeout: 5_000 });
      return openDialog(page, 'Passwort ändern');
    },
  },
  {
    name: 'rename-own-meal-name',
    url: () => '/settings/meals',
    open: async (page) => {
      await page.getByRole('button', { name: /^Zweites Frühstück$/ }).click();
      return openDialog(page, 'Umbenennen');
    },
  },
  {
    name: 'meal-menu',
    url: () => '/',
    open: async (page) => {
      await page.getByRole('button', { name: 'Aktionen für Frühstück' }).click();
      return openMenu(page);
    },
  },
  {
    name: 'meal-name-menu',
    url: () => '/',
    open: async (page) => {
      // The card's head is a link; a long press (its mouse way: a right click) opens the name picker.
      await mealHeadLink(page, 'Frühstück').click({ button: 'right' });
      return openMenu(page);
    },
  },
  {
    name: 'training-card-menu',
    url: () => '/',
    open: async (page) => {
      await page.getByRole('button', { name: 'Aktionen für Training' }).click();
      return openMenu(page);
    },
  },
  {
    name: 'clipboard-menu',
    url: () => '/',
    // The diary head's ⋯ shows the clipboard group only while something is copied: copy breakfast first.
    open: async (page) => {
      await page.getByRole('button', { name: 'Aktionen für Frühstück' }).click();
      await page.getByRole('menuitem', { name: 'Kopieren' }).click();
      await expect(page.getByRole('menu')).toHaveCount(0);
      await page.getByRole('button', { name: 'Aktionen für den Tag' }).click();
      await expect(page.getByRole('menu').getByText('Kopiert')).toBeVisible();
      return openMenu(page);
    },
  },
  {
    name: 'header-meal-picker',
    url: (s) => `/photo?date=${s.today}&meal=1&form=1`,
    open: async (page) => {
      await page.getByRole('button', { name: /^Mahlzeit: / }).click();
      return openMenu(page);
    },
  },
  {
    name: 'photo-time',
    url: (s) => `/progress/photos/${s.progressPhotoId}`,
    open: async (page) => {
      await page.getByRole('button', { name: /^Tag und Uhrzeit: / }).click();
      return openDialog(page, 'Tag und Uhrzeit');
    },
  },
];
