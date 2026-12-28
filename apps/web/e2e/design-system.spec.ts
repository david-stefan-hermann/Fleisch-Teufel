import { expect, test, type Page } from '@playwright/test';
import { expectClosed, openGallery } from './gallery';
import { rowEndViolations } from './rowEnds';
import {
  animationsDone,
  contrastViolations,
  headActionViolations,
  headClusterViolations,
  headLineViolations,
  headOverlapViolations,
  sliderValueViolations,
  smallTargets,
} from './tapTargets';

/**
 * The gallery `/design` holds every component of the library: on it every control is at least 44 px
 * to hit, every text reaches its contrast and the end signs of the rows of a card stand on one line,
 * in both themes (design system E36, E37). Runs on
 * Chromium and on WebKit (iPhone profiles). Every menu, select list and dialog of the gallery is
 * opened and checked inside its layer, one test each, so a slow engine never runs into the timeout.
 */

// Each test opens the gallery with its own account: they share nothing, so they spread over the
// workers (one after the other they take about 11 minutes in Chromium, 19 in WebKit).
test.describe.configure({ mode: 'parallel' });

const THEMES = [
  ['Hell', 'light'],
  ['Dunkel', 'dark'],
] as const;

/** Switches the gallery's theme and waits until the new colours are drawn. */
async function theme(page: Page, label: string, cls: string) {
  await page.getByRole('radio', { name: label, exact: true }).first().click();
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${cls}\\b`));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

test('the gallery: every control 44 px to hit, every text in contrast, light and dark', async ({ page }) => {
  // The whole gallery twice for tap targets and two themes of pixel measurements: WebKit needs about a
  // minute and a half for it.
  test.setTimeout(180_000);
  await openGallery(page);
  expect(await smallTargets(page)).toEqual([]);
  expect(await rowEndViolations(page)).toEqual([]);
  expect(await headOverlapViolations(page)).toEqual([]);
  // One action per head, one line heads, the head cluster (plan 2026-12-koepfe-ein-menue, H1, H5, H6).
  expect(await headActionViolations(page)).toEqual([]);
  expect(await headLineViolations(page)).toEqual([]);
  expect(await headClusterViolations(page)).toEqual([]);
  expect(await sliderValueViolations(page)).toEqual([]);
  for (const [label, cls] of THEMES) {
    await theme(page, label, cls);
    expect(await contrastViolations(page), label).toEqual([]);
  }
  expect(await smallTargets(page)).toEqual([]);
});

/** The gallery's layers: how to open each and the element it opens. */
const LAYERS: { name: string; role: 'button' | 'combobox'; within: string }[] = [
  // Menus and select lists.
  { name: 'Zwischenablage', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  // `HeadMenu`: a full card head (a link item first), with the clipboard group, and with pin, edit, save and refresh.
  { name: 'Kartenkopf Aktionen', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  { name: 'Aktionen für den Tag', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  { name: 'Aktionen für Haferflocken', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  // An item that says why it waits, and the plus of the `EntryComposer`.
  { name: 'Aktionen für die Auswahl', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  { name: 'Hinzufügen', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  { name: 'Frühstück, Name ändern', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  { name: 'Mahlzeit wählen', role: 'button', within: '[data-slot=dropdown-menu-content]' },
  { name: 'Der Tag beginnt um', role: 'combobox', within: '[data-slot=select-content]' },
  { name: 'Lebensmittel aus der Datenbank', role: 'combobox', within: '[data-slot=select-content]' },
  // Every button of the gallery that opens a dialog (plan 2026-12-designsystem-umstellung, section 7).
  ...[
    'Uhrzeit ändern',
    'Gewicht bearbeiten',
    'Eigener Name',
    // `NameTitle`: "Umbenennen".
    'Quark-Bowl, Name ändern',
    'Neu analysieren',
    'Editor verlassen',
    'Endgültig löschen',
    // `ShakeUndo`: the question after a shake (the button reports one).
    'Handy schütteln',
    'Pose hinzufügen',
    // `FullscreenOverlay`: a full-screen layer with its own header, X and footer.
    'Vollbild-Layer öffnen',
    // The big photo over the dimmed page (`PhotoViewerOverlay`).
    'Foto 1 groß anzeigen',
  ].map((name) => ({ name, role: 'button' as const, within: '[role=dialog]' })),
  // The "Eintragen" sheet of the tab bar's "+".
  { name: 'Eintragen-Menü öffnen', role: 'button', within: '[data-slot=drawer-content]' },
];

for (const [label, cls] of THEMES) {
  for (const { name, role, within } of LAYERS) {
    test(`gallery layer "${name}" (${label}): every control 44 px to hit, text in contrast`, async ({
      page,
    }) => {
      await openGallery(page);
      await theme(page, label, cls);
      await page.getByRole(role, { name, exact: true }).click();
      await expect(page.locator(within)).toBeVisible();
      // Menus, lists and dialogs zoom or fade in: measure once they stand.
      await animationsDone(page, within);
      expect(await smallTargets(page, within)).toEqual([]);
      expect(await contrastViolations(page, within)).toEqual([]);
      expect(await rowEndViolations(page, within)).toEqual([]);
      expect(await sliderValueViolations(page, within)).toEqual([]);
      await page.keyboard.press('Escape');
      await expectClosed(page.locator(within));
    });
  }
}

/** The toast with "Rückgängig" of the gallery's button "undo" (`notify.undo`). */
const TOAST = '[data-sonner-toast]';

async function showUndoToast(page: Page) {
  const trigger = page.getByRole('button', { name: 'undo', exact: true });
  await trigger.scrollIntoViewIfNeeded();
  // By the keyboard: the focus on "Rückgängig" is keyboard focus afterwards (`:focus-visible`).
  await trigger.focus();
  await page.keyboard.press('Enter');
  const toast = page.locator(TOAST);
  await expect(toast).toHaveCount(1);
  await expect(toast.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
  return toast;
}

for (const [label, cls] of THEMES) {
  test(`gallery layer toast (${label}): every control 44 px to hit, text in contrast`, async ({ page }) => {
    await openGallery(page);
    await theme(page, label, cls);
    const toast = await showUndoToast(page);
    // The pointer on its text holds the toast (sonner pauses its time) while the checks run.
    await toast.locator('[data-title]').hover();
    await animationsDone(page, TOAST);
    // With an action a toast is 62 px high, one without at least 56 px (`TOASTER_PROPS`).
    expect((await toast.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
    expect(await smallTargets(page, TOAST)).toEqual([]);
    expect(await contrastViolations(page, TOAST)).toEqual([]);
  });
}

test('a toast with "Rückgängig" stays while keyboard focus is on it (WCAG 2.2.1)', async ({ page }) => {
  await openGallery(page);
  const toast = await showUndoToast(page);
  const undo = toast.getByRole('button', { name: 'Rückgängig' });
  await undo.focus();
  expect(await undo.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  // Longer than its time (`ACTION_MS`, 10 s): still there, the focus still on it.
  await page.waitForTimeout(11_500);
  await expect(undo).toBeVisible();
  await expect(undo).toBeFocused();
});
