import { expect, test, type Page } from '@playwright/test';
import { pickFromPage } from './headMenu';
import { openSeeded } from './openSeeded';
import type { SeedRefs } from './routeList';
import { seedRoutes } from './routeSeed';

/**
 * A save that wrote over stored values says "… geändert" and comes back through "Rückgängig", by a finger, and the
 * old values survive a reload. Which records go back is checked in `test/edit-undo-twin.test.tsx`; here the real
 * pages with their real toast.
 */

async function seededAccount(page: Page): Promise<SeedRefs> {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).tap();
  await page
    .getByLabel('E-Mail')
    .fill(`e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).tap();
  await expect(page).toHaveURL(/\/onboarding$/);
  const refs = await seedRoutes(page);
  await openSeeded(page, '/', page.getByText('Quark-Bowl').first());
  return refs;
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Taps "Rückgängig" of the toast that says exactly `text`, which then goes without another one. */
async function takeBack(page: Page, text: string | RegExp) {
  const toast = page.locator('[data-sonner-toast]').filter({ has: page.getByText(text, { exact: true }) });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
}

/** One value of a page changed, saved, taken back; `save` closes the page. */
async function changeField(
  page: Page,
  o: { url: string; label: string; from: string; to: string; save: string; toast: string },
) {
  const field = page.getByLabel(o.label, { exact: true });
  await page.goto(o.url);
  await expect(field).toHaveValue(o.from);
  await field.fill(o.to);
  await field.blur();
  await button(page, o.save).tap();
  await takeBack(page, o.toast);
  await page.goto(o.url);
  await expect(field).toHaveValue(o.from);
}

const APPLY = 'Änderungen übernehmen';

test('a changed diary entry comes back', async ({ page }) => {
  const refs = await seededAccount(page);
  await changeField(page, {
    url: `/quick-add?entryId=${refs.quickEntryId}`,
    label: 'Kalorien',
    from: '120',
    to: '155',
    save: APPLY,
    toast: '„Cappuccino mit Hafermilch“ geändert',
  });
  await changeField(page, {
    url: `/exercise-entry/${refs.exerciseEntryId}`,
    label: 'Dauer',
    from: '30',
    to: '45',
    save: APPLY,
    toast: '„Laufen / Joggen“ geändert',
  });
});

test('changed goals and a changed profile come back', async ({ page }) => {
  await seededAccount(page);
  await changeField(page, {
    url: '/goals',
    label: 'Kalorien',
    from: '2200',
    to: '2300',
    save: 'Speichern',
    toast: 'Ziele geändert, gelten ab heute',
  });
  await changeField(page, {
    url: '/settings/profile',
    label: 'Größe',
    from: '182',
    to: '185',
    save: 'Speichern',
    toast: 'Profil geändert',
  });
});

test('a cleared goal field stays empty while it is typed anew', async ({ page }, info) => {
  await seededAccount(page);
  await page.goto('/goals');
  for (const [label, next] of [
    ['Kalorien', '2300'],
    ['Protein', '160'],
  ] as const) {
    const field = page.getByLabel(label, { exact: true });
    await field.tap();
    await field.selectText();
    await page.keyboard.press('Backspace');
    await expect(field).toHaveValue('');
    await expect(button(page, 'Speichern')).toBeDisabled();
    await page.screenshot({ path: info.outputPath(`goals-empty-${label}.png`) });
    await field.pressSequentially(next);
    await expect(field).toHaveValue(next);
    await expect(button(page, 'Speichern')).toBeEnabled();
  }
  await button(page, 'Speichern').tap();
  await expect(page.getByText('Ziele geändert, gelten ab heute', { exact: true })).toBeVisible();
  await page.goto('/goals');
  await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue('2300');
  await expect(page.getByLabel('Protein', { exact: true })).toHaveValue('160');
});

test('a group and a package get a removed part back after saving', async ({ page }) => {
  const refs = await seededAccount(page);
  for (const { url, part, name } of [
    {
      url: `/diary-group/${refs.photoGroupId}?date=${refs.today}`,
      part: /^Tomatensauce.* entfernen$/,
      name: 'Nudeln mit Tomatensoße',
    },
    {
      url: `/diary-training/${refs.trainingGroupId}?date=${refs.today}`,
      part: /^Laufen.* entfernen$/,
      name: 'Oberkörper und Lauf im Park mit Intervallen',
    },
  ]) {
    await page.goto(url);
    const remove = page.getByRole('button', { name: part });
    await remove.tap();
    await expect(remove).toHaveCount(0);
    await button(page, APPLY).tap();
    await takeBack(page, `„${name}“ geändert`);
    await page.goto(url);
    await expect(remove).toHaveCount(1);
  }
});

test('a changed creatine phase comes back', async ({ page }) => {
  await seededAccount(page);
  await page.goto('/settings/creatine');
  const row = page.getByRole('button', { name: /^Ladephase/ });
  const dialog = page.getByRole('dialog', { name: 'Kreatin-Phase' });
  await row.tap();
  const start = dialog.getByLabel('Beginn');
  const before = await start.inputValue();
  await start.fill(before.replace(/^\d{4}/, (y) => String(Number(y) - 1)));
  await dialog.getByRole('button', { name: APPLY }).tap();
  await expect(dialog).toHaveCount(0);
  await takeBack(page, 'Kreatin-Phase geändert');
  await page.reload();
  await row.tap();
  await expect(start).toHaveValue(before);
});

test('a saved meal, a saved training and an own food come back', async ({ page }) => {
  const refs = await seededAccount(page);
  for (const { url, part, name } of [
    {
      url: `/meals/${refs.mealId}`,
      part: /^Apfel.* entfernen$/,
      name: 'Quark-Bowl mit Beeren, Honig und gerösteten Mandeln',
    },
    {
      url: `/trainings/${refs.templateId}`,
      part: /^Laufen.* entfernen$/,
      name: 'Oberkörper und Lauf im Park mit Intervallen',
    },
  ]) {
    await page.goto(url);
    const remove = page.getByRole('button', { name: part });
    await remove.tap();
    await expect(remove).toHaveCount(0);
    await button(page, 'Speichern').tap();
    await takeBack(page, `„${name}“ geändert`);
    await page.goto(url);
    await expect(remove).toHaveCount(1);
    await expect(button(page, 'Speichern')).toBeDisabled();
  }
  await page.goto(`/custom-food/${refs.ownFoodId}`);
  const kcal = page.getByLabel('Kalorien', { exact: true });
  const before = await kcal.inputValue();
  await kcal.fill('123');
  await kcal.blur();
  await button(page, 'Speichern').tap();
  await takeBack(page, /^„.*“ geändert$/);
  await page.goto(`/custom-food/${refs.ownFoodId}`);
  await expect(kcal).toHaveValue(before);
});

test('an own sport comes back', async ({ page }) => {
  await seededAccount(page);
  await page.goto('/custom-sports');
  await page.getByRole('button', { name: 'Stand-up-Paddling auf dem See' }).first().tap();
  const dialog = page.getByRole('dialog', { name: 'Eigene Sportart' });
  await dialog.getByLabel('Name').fill('Paddeln');
  await dialog.getByRole('button', { name: 'Speichern' }).tap();
  await expect(dialog).toHaveCount(0);
  await takeBack(page, '„Paddeln“ geändert');
  await page.reload();
  await expect(page.getByText('Paddeln', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Stand-up-Paddling auf dem See').first()).toBeVisible();
});

test('an emptied note of the day comes back, any other change says nothing', async ({ page }) => {
  await seededAccount(page);
  const note = page.getByRole('textbox', { name: 'Notiz', exact: true });
  const toasts = page.locator('[data-sonner-toast]');
  await note.fill('Gut geschlafen, viel gelaufen');
  await note.blur();
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(note).toHaveValue('Gut geschlafen, viel gelaufen');
  await expect(toasts).toHaveCount(0);
  await note.fill('');
  await takeBack(page, 'Notiz geleert');
  await expect(note).toHaveValue('Gut geschlafen, viel gelaufen');
  await page.reload();
  await expect(note).toHaveValue('Gut geschlafen, viel gelaufen');
});

test('a saved meal and a saved training updated from the diary come back with their entries', async ({
  page,
}) => {
  const refs = await seededAccount(page);
  for (const { logged, saved, part, name, asks } of [
    {
      logged: `/diary-group/seed-g-bowl?date=${refs.today}`,
      saved: `/meals/${refs.mealId}`,
      part: /^Apfel.* entfernen$/,
      name: 'Quark-Bowl mit Beeren, Honig und gerösteten Mandeln',
      asks: true,
    },
    {
      logged: `/diary-training/${refs.trainingGroupId}?date=${refs.today}`,
      saved: `/trainings/${refs.templateId}`,
      part: /^Laufen.* entfernen$/,
      name: 'Oberkörper und Lauf im Park mit Intervallen',
      asks: false,
    },
  ]) {
    await page.goto(logged);
    const remove = page.getByRole('button', { name: part });
    await remove.tap();
    await expect(remove).toHaveCount(0);
    await pickFromPage(page, `„${name}“ aktualisieren`, { how: 'tap' });
    if (asks) await page.getByRole('dialog').getByRole('button', { name: 'Aktualisieren' }).tap();
    await takeBack(page, `„${name}“ geändert`);
    for (const url of [saved, logged]) {
      await page.goto(url);
      await expect(remove).toHaveCount(1);
    }
  }
});

test('the start of the day comes back', async ({ page }) => {
  await seededAccount(page);
  await page.goto('/settings/day-start');
  const field = page.getByRole('combobox', { name: 'Der Tag beginnt um' });
  await expect(field).toHaveText('5 Uhr');
  await field.tap();
  await page.getByRole('option', { name: '3 Uhr' }).tap();
  await expect(field).toHaveText('3 Uhr');
  await takeBack(page, 'Tagesbeginn von 5 auf 3 Uhr geändert');
  await expect(field).toHaveText('5 Uhr');
  await page.reload();
  await expect(field).toHaveText('5 Uhr');
});

test.describe('the reminder', () => {
  // The browser's push service and the server's keys are stood in for; no worker answers the page's requests.
  test.use({ serviceWorkers: 'block' });

  test('switch, time and subscription come back together, also after the page was left', async ({ page }) => {
    let held: { remindAt: string; tz: string } | null = null;
    await page.addInitScript(() => {
      const KEY = 'e2e.subscribed';
      const sub = {
        endpoint: 'https://push.example/1',
        toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }),
        unsubscribe: async () => (sessionStorage.removeItem(KEY), true),
      };
      const pushManager = {
        getSubscription: async () => (sessionStorage.getItem(KEY) ? sub : null),
        subscribe: async () => (sessionStorage.setItem(KEY, '1'), sub),
      };
      Object.defineProperty(navigator, 'standalone', { get: () => true });
      Object.defineProperty(navigator, 'serviceWorker', {
        value: Object.assign(new EventTarget(), {
          controller: null,
          ready: new Promise(() => {}),
          getRegistration: async () => ({ pushManager }),
          getRegistrations: async () => [],
          register: () => new Promise(() => {}),
        }),
      });
      Object.defineProperty(window, 'PushManager', { value: class {} });
      Object.defineProperty(window, 'Notification', { value: { permission: 'granted' } });
    });
    await page.route('**/api/push/config', (r) => r.fulfill({ json: { enabled: true, publicKey: 'AAAA' } }));
    await page.route('**/api/push/subscription*', (r) => {
      const method = r.request().method();
      if (method === 'PUT') held = r.request().postDataJSON() as typeof held;
      if (method === 'DELETE') held = null;
      return r.fulfill(
        held || method === 'DELETE' ? { json: held ?? { ok: true } } : { status: 404, json: {} },
      );
    });
    const subscribed = () => page.evaluate(() => sessionStorage.getItem('e2e.subscribed') === '1');
    const toggle = page.getByRole('switch', { name: 'Täglich erinnern' });
    const time = page.getByLabel('Uhrzeit');
    const stored = () => held?.remindAt ?? null;

    await seededAccount(page);
    await page.goto('/more');
    await page.getByRole('link', { name: 'Erinnerung' }).tap();
    await toggle.tap();
    await takeBack(page, 'Erinnerung täglich um 20:00 Uhr');
    await expect(toggle).not.toBeChecked();
    expect([stored(), await subscribed()]).toEqual([null, false]);

    await toggle.tap();
    await expect.poll(stored).toBe('20:00');
    // Without the toast of this step.
    await page.reload();
    await expect(toggle).toBeChecked();
    await time.fill('07:30');
    await time.blur();
    await takeBack(page, 'Erinnerung von 20:00 auf 07:30 Uhr geändert');
    await expect(time).toHaveValue('20:00');
    expect([stored(), await subscribed()]).toEqual(['20:00', true]);

    // Switched off, the page left, taken back there.
    await toggle.tap();
    await expect(page.getByText('Erinnerung aus', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Zurück' }).tap();
    await expect(page).toHaveURL(/\/more$/);
    await takeBack(page, 'Erinnerung aus');
    await expect.poll(async () => [stored(), await subscribed()]).toEqual(['20:00', true]);
    await page.getByRole('link', { name: 'Erinnerung' }).tap();
    await expect(toggle).toBeChecked();
    await expect(time).toHaveValue('20:00');
  });
});

test('an emptied note comes back after the day was closed, and the day stays closed', async ({ page }) => {
  await seededAccount(page);
  const note = page.getByRole('textbox', { name: 'Notiz', exact: true });
  await note.fill('Gut geschlafen, viel gelaufen');
  await note.blur();
  await page.waitForTimeout(1000);
  await note.fill('');
  await page.getByRole('link', { name: 'Tag abschließen' }).tap();
  await button(page, 'Tag abschließen').tap();
  await expect(page.getByText(/^Abgeschlossen um/)).toBeVisible();
  // The toast of the closed day lies on that of the note: a tap on it spreads them.
  await page.locator('[data-sonner-toast]').getByText('Tag abgeschlossen', { exact: true }).tap();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'Notiz geleert' });
  await toast.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(note).toHaveValue('Gut geschlafen, viel gelaufen');
  await page.reload();
  await expect(note).toHaveValue('Gut geschlafen, viel gelaufen');
  await expect(page.getByText(/^Abgeschlossen um/)).toBeVisible();
});
