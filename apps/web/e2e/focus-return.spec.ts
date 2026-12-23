import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectClosed } from './gallery';

type How = 'tap' | 'click' | 'key';

/**
 * After a dialog or a menu closes, the focus is back on the button that opened it (WAI-ARIA APG dialog and
 * menu button, WCAG 2.4.3), whether it was opened by a tap, the mouse or the keyboard. Safari on the iPhone
 * gives a tapped button no focus, so without care the focus fell onto `body` there and VoiceOver started
 * again at the top of the page. Runs on Chromium and on WebKit (iPhone profiles) against the gallery
 * `/design`.
 */

/**
 * Safari on the iPhone (and on the Mac) does not focus a button that is tapped or clicked. Playwright's
 * engines do, Linux WebKit included, so the tap tests take that focus away the way Safari never gives it:
 * a pressed button keeps the focus where it was.
 */
function noFocusOnPress() {
  document.addEventListener(
    'mousedown',
    (event) => {
      if (event.target instanceof Element && event.target.closest('button, [role="button"]'))
        event.preventDefault();
    },
    true,
  );
}

async function openGallery(page: Page, how: How) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  if (how === 'tap') await page.context().addInitScript(noFocusOnPress);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`focus-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  // WebKit reports the commit of the onboarding route as a navigation, which would interrupt a `goto`.
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  await page.goto('/design');
  // As in `gallery.ts`: the largest lazy chunk takes WebKit more than 5 s on a busy machine.
  await expect(page.getByRole('heading', { name: 'Designsystem' })).toBeVisible({ timeout: 20_000 });
}

/** Opens the layer the way the person does: a finger, the mouse, or the focus on the button and Enter. */
async function open(page: Page, trigger: Locator, how: How) {
  await trigger.scrollIntoViewIfNeeded();
  if (how === 'tap') await trigger.tap();
  else if (how === 'click') await trigger.click();
  else {
    await trigger.focus();
    await page.keyboard.press('Enter');
  }
}

/**
 * The focus ring follows what led there: back from a key the button shows it, back from a finger or the
 * mouse it does not (the select once kept a red ring on its field after a click; `focusBack`).
 */
async function expectRing(trigger: Locator, how: How) {
  const ring = await trigger.evaluate((el) => el.matches(':focus-visible'));
  expect(ring, `focus ring on the button after closing by ${how}`).toBe(how === 'key');
}

const DIALOGS = ['Uhrzeit ändern', 'Gewicht bearbeiten', 'Eigener Name', 'Endgültig löschen'];

for (const how of ['tap', 'click', 'key'] as const) {
  for (const name of DIALOGS) {
    test(`dialog "${name}" opened by ${how}: Escape gives the focus back to its button`, async ({ page }) => {
      await openGallery(page, how);
      const trigger = page.getByRole('button', { name, exact: true });
      await open(page, trigger, how);
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expectClosed(dialog);
      await expect(trigger).toBeFocused();
    });
  }

  test(`dialog opened by ${how}: "Abbrechen" gives the focus back to its button`, async ({ page }) => {
    await openGallery(page, how);
    const trigger = page.getByRole('button', { name: 'Uhrzeit ändern', exact: true });
    await open(page, trigger, how);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const cancel = dialog.getByRole('button', { name: 'Abbrechen' });
    if (how === 'tap') await cancel.tap();
    else if (how === 'click') await cancel.click();
    else {
      await cancel.focus();
      await page.keyboard.press('Enter');
    }
    await expectClosed(dialog);
    await expect(trigger).toBeFocused();
    await expectRing(trigger, how);
  });

  test(`menu ⋯ opened by ${how}: Escape gives the focus back to its button`, async ({ page }) => {
    await openGallery(page, how);
    const trigger = page.getByRole('button', { name: 'Zwischenablage', exact: true });
    await open(page, trigger, how);
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expectClosed(menu);
    await expect(trigger).toBeFocused();
  });

  test(`menu ⋯ opened by ${how}: choosing an item gives the focus back to its button`, async ({ page }) => {
    await openGallery(page, how);
    const trigger = page.getByRole('button', { name: 'Zwischenablage', exact: true });
    await open(page, trigger, how);
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    const item = menu.getByRole('menuitem', { name: 'Zwischenablage leeren' });
    if (how === 'tap') await item.tap();
    else if (how === 'click') await item.click();
    else {
      await item.focus();
      await page.keyboard.press('Enter');
    }
    await expectClosed(menu);
    await expect(trigger).toBeFocused();
    await expectRing(trigger, how);
  });

  for (const close of ['Escape', 'X'] as const) {
    test(`full-screen layer opened by ${how}: ${close} gives the focus back to its button`, async ({
      page,
    }) => {
      await openGallery(page, how);
      const trigger = page.getByRole('button', { name: 'Vollbild-Layer öffnen', exact: true });
      await open(page, trigger, how);
      const layer = page.getByRole('dialog', { name: 'Vollbild-Layer' });
      await expect(layer).toBeVisible();
      // The focus starts on the X.
      const x = layer.getByRole('button', { name: 'Schließen' });
      await expect(x).toBeFocused();
      if (close === 'Escape') await page.keyboard.press('Escape');
      else if (how === 'tap') await x.tap();
      else if (how === 'click') await x.click();
      else await page.keyboard.press('Enter');
      await expectClosed(layer);
      await expect(trigger).toBeFocused();
    });
  }
}
