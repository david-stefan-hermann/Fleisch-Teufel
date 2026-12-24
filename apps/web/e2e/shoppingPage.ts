import { expect, test, type Browser, type Page } from '@playwright/test';
import { animationsDone } from './tapTargets';

/** What the specs of the shopping lists share: an account, a list, its rows, the measure for double lines. */

const PASSWORD = 'e2e-password-123';

export async function register(page: Page): Promise<string> {
  const email = `shopping-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    // Not asked for shaking at the first deletion (`shopping.spec.ts` has a test for it).
    if (!localStorage.getItem('e2e.askForShake')) localStorage.setItem('ft.shake', 'off');
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  return email;
}

export const field = (page: Page) => page.getByRole('textbox');
/** The arrow beside the field, the only way to send. */
export const send = (page: Page) => page.getByRole('button', { name: /^(Eintrag anlegen|Speichern)$/ }).tap();
/** The pencil of an entry, or of a list in the overview. */
export const entry = (page: Page, text: string) =>
  page.getByRole('button', { name: `„${text}“ ändern`, exact: true });
/** The name of the open list, in the head: a tap renames it. */
export const listName = (page: Page, name: string) =>
  page.getByRole('button', { name: `${name}, Name ändern`, exact: true });
export const row = (page: Page, text: string) => page.locator('[data-entry]').filter({ hasText: text });
export const circle = (page: Page, text: string) =>
  page.getByRole('checkbox', { name: `„${text}“ erledigt` });
export const checked = (page: Page) => page.getByRole('checkbox', { checked: true, name: /auswählen$/ });
/** The shopping pages show none; other pages do. */
export const toast = (page: Page, text: string) => page.getByText(text, { exact: true });
export const toasts = (page: Page) => page.locator('[data-sonner-toast]');
/** The note over the field that says what went wrong. */
export const problem = (page: Page) => page.locator('[data-page-footer]').getByRole('alert');

const pageMenu = (page: Page) =>
  page.getByRole('button', { name: /^Aktionen für (die Liste|Einkaufslisten)$/ });

/** Opens the ⋯ of the page and waits until "Rückgängig" there names this; nothing said so in a toast. */
async function undoItem(page: Page, label: string) {
  const item = page.getByRole('menuitem', { name: /^Rückgängig/ });
  await expect(async () => {
    if (!(await item.isVisible())) await pageMenu(page).tap({ timeout: 2000 });
    await expect(item).toHaveText(`Rückgängig${label}`, { timeout: 1000 });
  }).toPass();
  await expect(toasts(page)).toHaveCount(0);
  return item;
}

/** What was done last on this page, by its name. */
export async function expectDone(page: Page, label: string) {
  await undoItem(page, label);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Takes back what was done last, which has this name, through the ⋯. */
export async function takeBack(page: Page, label: string) {
  await (await undoItem(page, label)).tap();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Shakes the phone: what an iPhone reports, 60 times a second, without a prompt for the permission. */
export const shake = (page: Page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 30; i++) {
      const acceleration = { x: 28 * Math.sin(i * 0.9), y: 6 * Math.cos(i), z: 2 };
      const motion = { acceleration, accelerationIncludingGravity: null };
      window.dispatchEvent(Object.assign(new Event('devicemotion'), motion));
      await new Promise((r) => setTimeout(r, 16));
    }
  });

/** Entries and group heads (as `[Name]`) from top to bottom. */
export const orderOf = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-entry]')]
      .map((el) => {
        const pencil = el.querySelector('button[aria-label$="ändern"]')?.getAttribute('aria-label');
        const name = (
          el.querySelector('h2, a')?.textContent ??
          pencil?.replace(/^„(.*)“ ändern$/s, '$1') ??
          el.textContent
        ).trim();
        return { name: el.querySelector('h2') ? `[${name}]` : name, top: el.getBoundingClientRect().top };
      })
      .sort((a, b) => a.top - b.top)
      .map((r) => r.name),
  );
export const expectOrder = (page: Page, order: string[]) => expect.poll(() => orderOf(page)).toEqual(order);

export async function newList(page: Page, texts: string[]) {
  await page.goto('/shopping');
  await page.getByRole('button', { name: 'Neue Liste', exact: true }).tap();
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  if (texts.length === 0) return;
  await field(page).fill(texts.join('\n'));
  await send(page);
  await expect(entry(page, texts.at(-1)!)).toBeVisible();
}

export async function choose(page: Page, menu: string, item: string) {
  await page.getByRole('button', { name: menu, exact: true }).tap();
  await page.getByRole('menuitem', { name: item, exact: true }).tap();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

export async function group(page: Page, name: string, texts: string[]) {
  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  for (const t of texts) await page.getByRole('checkbox', { name: `„${t}“ auswählen` }).tap();
  await choose(page, 'Aktionen für die Auswahl', 'Gruppieren');
  await expect(field(page)).toBeFocused();
  await field(page).fill(name);
  await send(page);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

/** Drawn lines of the page less than 12 px apart, with their distance (the two of a box around a control do not count). */
export const doubleLines = (page: Page) =>
  page.evaluate(() => {
    const lines: number[] = [];
    const seen = (y: number) => y >= 0 && y <= innerHeight;
    for (const el of document.querySelectorAll<HTMLElement>(
      '[data-page-head], [data-page-footer], main *:not(button, button *)',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width < innerWidth * 0.9 || r.height === 0) continue;
      const s = getComputedStyle(el);
      const drawn = (color: string) => !/^(transparent|rgba\(.*, 0\))$/.test(color);
      if (parseFloat(s.borderTopWidth) > 0 && drawn(s.borderTopColor) && seen(r.top)) lines.push(r.top);
      if (parseFloat(s.borderBottomWidth) > 0 && seen(r.bottom)) lines.push(r.bottom - 1);
    }
    lines.sort((a, b) => a - b);
    const [head, foot] = ['[data-page-head]', '[data-page-footer]'].map((q) =>
      document.querySelector(q)?.getBoundingClientRect(),
    );
    // What scrolled under the head or the footer is behind them.
    const visible = lines.filter((y) => y >= (head?.bottom ?? 0) - 1.5 && y <= (foot?.top ?? 1e6) + 1.5);
    return visible.flatMap((y, i) => {
      const gap = i ? y - visible[i - 1]! : 0;
      return gap > 1.5 && gap < 12 ? [`${gap.toFixed(1)} px at ${y.toFixed(1)}`] : [];
    });
  });

export async function shot(page: Page, name: string) {
  await animationsDone(page);
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
}

/** The same account on a second device. */
export async function secondDevice(browser: Browser, email: string): Promise<Page> {
  const use = test.info().project.use;
  const other = await browser.newContext({
    baseURL: use.baseURL,
    viewport: use.viewport,
    userAgent: use.userAgent,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    locale: use.locale,
  });
  await other.addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  const second = await other.newPage();
  await second.goto('/login');
  await second.getByLabel('E-Mail').fill(email);
  await second.getByLabel('Passwort').fill(PASSWORD);
  await second.getByRole('button', { name: 'Anmelden' }).click();
  await expect(second).not.toHaveURL(/login/);
  return second;
}
