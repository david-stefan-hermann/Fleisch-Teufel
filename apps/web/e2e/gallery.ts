import { expect, type Locator, type Page } from '@playwright/test';
import { animationsDone, networkQuiet } from './tapTargets';

/**
 * Opens the gallery `/design` with a fresh account, the way the gallery specs need it: drawings and
 * fonts loaded, colour transitions off, the one-time step animation of `AnalyzingOverlay` ended.
 */
export async function openGallery(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`design-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  // The router commits the onboarding route once its page is drawn; WebKit reports that commit as a
  // navigation, which would interrupt a `goto` started before it.
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  await page.goto('/design');
  // The gallery is the largest lazy chunk: WebKit under the full parallel run takes more than 5 s.
  await expect(page.getByRole('heading', { name: 'Designsystem' })).toBeVisible({ timeout: 20_000 });
  // The lazily loaded drawings and fonts are in.
  await networkQuiet(page);
  // A theme switch runs the colour transitions of badges, fields and toggles (`transition-[color]`):
  // axe would read their text colour halfway, in the old theme. The checks are about the colours that
  // stay, so transitions are off on this page. (A plain element: `addStyleTag` waits for a load event
  // WebKit does not always send for an inline style.)
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = '*, *::before, *::after { transition: none !important; }';
    document.head.append(style);
  });
  // `AnalyzingOverlay` shows its three steps one after the other once (7.7 s, `.ai-steps`): a step
  // that is fading has no contrast to speak of. Wait until every step animation has ended (the last one
  // stands), however slow the engine; `animationsDone` alone gave up after its time now and then (N23).
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.querySelectorAll('.ai-steps > span')].every((el) =>
            el.getAnimations().every((a) => a.playState === 'finished'),
          ),
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
  // Then it stands still for the checks: the last step shown, the scan line (an endless gradient that
  // moves behind the text, which neither axe nor a screenshot can read reliably) at its start, above the
  // box. Both are what the person sees once the steps have run, minus the motion.
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent =
      '.ai-scan { animation: none !important; } .ai-steps > span { animation: none !important; opacity: 0 !important; } .ai-steps > span:last-child { opacity: 1 !important; }';
    document.head.append(style);
  });
  await animationsDone(page);
}

/**
 * Waits until a dialog, menu or layer of the gallery has left the page after Escape or a button closed it.
 * Radix keeps a closed dialog or menu in the DOM (`data-state="closed"`) until its exit animation has
 * ended, and the animation only advances when the engine draws a frame. On opening and on closing a
 * dialog WebKit draws the whole gallery again in software (about 28 000 px high, the masked devil pattern
 * under all of it; without the pattern the frame is short): alone that one frame takes about 2 s, next to
 * other browsers of a parallel run more than 5 s, while the exit animation stands at 0 ms.
 * The closing itself has happened at once; only its frames come late. So the wait is as long as the one
 * for the gallery's heading, and what is asserted (gone from the page) stays the same.
 */
export async function expectClosed(layer: Locator) {
  await expect(layer).toHaveCount(0, { timeout: 20_000 });
}
