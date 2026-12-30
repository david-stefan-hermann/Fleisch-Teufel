import { expect, test, type Browser, type Page } from '@playwright/test';
import { createAccount, PASSWORD } from './account';
import { animationsDone } from './tapTargets';

/** What the specs of the shopping lists share: an account, a list, its rows, the measure for double lines. */

export async function register(page: Page): Promise<string> {
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
  });
  return createAccount(page, 'shopping');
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

export const pageMenu = (page: Page) =>
  page.getByRole('button', { name: /^Aktionen für (die Liste|Einkaufslisten)$/ });

type Step = 'Rückgängig' | 'Wiederholen';

/** Opens the ⋯ of the page and waits until this item names this step (null: nothing to do); nothing said so in a toast. */
async function stepItem(page: Page, step: Step, label: string | null) {
  const item = page.getByRole('menuitem', { name: new RegExp(`^${step}`) });
  await expect(async () => {
    if (!(await item.isVisible())) await pageMenu(page).tap({ timeout: 2000 });
    await expect(item).toHaveText(`${step}${label ?? ''}`, { timeout: 1000 });
  }).toPass();
  if (label === null) await expect(item).toBeDisabled();
  else await expect(item).toBeEnabled();
  await expect(toasts(page)).toHaveCount(0);
  return item;
}

/** What the ⋯ of the page offers to take back and to do once more. */
export async function expectSteps(page: Page, undo: string | null, redo: string | null) {
  await stepItem(page, 'Rückgängig', undo);
  await stepItem(page, 'Wiederholen', redo);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** What was done last on this page, by its name. */
export async function expectDone(page: Page, label: string) {
  await stepItem(page, 'Rückgängig', label);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Takes back what was done last, which has this name, through the ⋯. */
export async function takeBack(page: Page, label: string) {
  await (await stepItem(page, 'Rückgängig', label)).tap();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Does once more what was taken back last, which has this name. */
export async function doAgain(page: Page, label: string) {
  await (await stepItem(page, 'Wiederholen', label)).tap();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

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
