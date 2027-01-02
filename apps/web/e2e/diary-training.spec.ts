import { expect, test, type Locator, type Page } from '@playwright/test';
import { createAccount } from './account';
import { appDay } from './days';
import { addFoodTo, menuItems, pageMenuItems, pickFromHead, pickFromPage } from './headMenu';
import { pageTitle, rename, shownName } from './rename';
import { expectQuickEntrySaved } from './quickEntry';
import { expectMealPage } from './mealName';

/** Registers a fresh account and leaves the onboarding (lands on the diary). */
async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page);
}

/** Saves the entries of a diary meal as a reusable meal: meal page, ⋯ menu, name dialog. */
async function saveDiaryMeal(page: Page, mealName: string, name: string) {
  await page.goto('/');
  await page.getByRole('link', { name: new RegExp(`^${mealName}`) }).click();
  await expectMealPage(page);
  await page.getByRole('button', { name: `Aktionen für ${mealName}` }).click();
  await page.getByRole('menuitem', { name: 'Als Meal speichern' }).click();
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  // Wait for the write to finish before any full reload (the click resolves earlier).
  await expect(page.getByText(`„${name}“ gespeichert`)).toBeVisible();
}

async function swipeLeft(page: Page, target: string | Locator) {
  const row = typeof target === 'string' ? page.getByText(target, { exact: true }).first() : target;
  // Centre the row: toasts sit at the bottom and would catch the pointer.
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  // Start inside the card even for right-aligned text (the page has a 16 px gutter).
  const x = Math.min(box.x + 200, page.viewportSize()!.width - 30);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dx of [10, 40, 80, 120, 160]) await page.mouse.move(x - dx, y);
  await page.mouse.up();
}

/**
 * Types into the training search and waits until the text is in the URL (debounced): a tap on a
 * result while that replace runs would be lost.
 */
async function searchTraining(page: Page, text: string, label = 'Sportart oder Training suchen') {
  await page.getByLabel(label).fill(text);
  if (text.length >= 2) await expect(page).toHaveURL(new RegExp(`[?&]q=${encodeURIComponent(text)}(&|$)`));
}

async function swipeRight(page: Page, target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await target.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dx of [10, 40, 80, 120, 160]) await page.mouse.move(x + dx, y);
  await page.mouse.up();
}

test('copy a training to another day, "Wie gestern" on an empty card', async ({ page }) => {
  await register(page);
  // Days as the app sees them.
  const days = await Promise.all([-3, -2, -1, 0].map((o) => appDay(page, o)));
  const day = (offset: number) => days[offset + 3]!;
  await page.goto(`/exercise?date=${day(-1)}`);
  await searchTraining(page, 'rad');
  await page.getByRole('link', { name: /^Radfahren/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByRole('link', { name: /^Radfahren/ })).toBeVisible();

  // Swipe right copies; only the training card offers to paste it (no meal does).
  await swipeRight(page, page.getByText('Radfahren', { exact: true }));
  await expect(page.getByText('„Radfahren“ kopiert')).toBeVisible();
  await page.getByRole('button', { name: 'Aktionen für Training' }).tap();
  await expect(page.getByRole('menuitem', { name: '„Radfahren“ einfügen' })).toBeVisible();
  await page.keyboard.press('Escape');
  for (const meal of await page.getByRole('button', { name: /^Aktionen für (?!Training$)/ }).all()) {
    await meal.tap();
    await expect(page.getByRole('menuitem', { name: 'Essen eintragen' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /einfügen$/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
  }
  await page.goto(`/?date=${day(-3)}`);
  await pickFromHead(page, 'Aktionen für Training', '„Radfahren“ einfügen', { how: 'tap' });
  await expect(page.getByText('„Radfahren“ eingetragen')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Radfahren/ })).toContainText(/30 Min\. · Mittel/);

  // The day after: the empty card offers yesterday's trainings as its first chip.
  await page.goto('/');
  await page.getByRole('button', { name: /^Wie gestern, 1 Training · \d+ kcal, eintragen$/ }).click();
  await expect(page.getByText('Trainings von gestern eingetragen')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Radfahren/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Wie gestern/ })).toHaveCount(0);
});

test('⋯ of the training card copies the whole day, pasting gives the same rows', async ({ page }) => {
  await register(page);
  const days = await Promise.all([-3, -2, -1, 0].map((o) => appDay(page, o)));
  const day = (offset: number) => days[offset + 3]!;
  for (const [query, sport] of [
    ['rad', 'Radfahren'],
    ['yoga', 'Yoga'],
  ] as const) {
    await page.goto(`/exercise?date=${day(-1)}`);
    await searchTraining(page, query);
    await page
      .getByRole('link', { name: new RegExp(`^${sport}`) })
      .first()
      .click();
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await expect(page.getByRole('link', { name: new RegExp(`^${sport}`) })).toBeVisible();
  }
  const rows = page.locator('[data-row]').filter({ has: page.locator('a[href^="/exercise-entry/"]') });
  const before = await rows.allInnerTexts();
  expect(before).toHaveLength(2);

  await page.getByRole('button', { name: 'Aktionen für Training' }).click();
  await page.getByRole('menuitem', { name: 'Kopieren' }).click();
  await expect(page.getByText(/^„Training .*“ kopiert$/)).toBeVisible();

  await page.goto(`/?date=${day(-3)}`);
  await pickFromHead(page, 'Aktionen für Training', /^„Training .*“ einfügen$/, { how: 'tap' });
  await expect(page.getByText(/^„Training .*“ eingetragen$/)).toBeVisible();
  await expect(rows).toHaveCount(2);
  expect(await rows.allInnerTexts()).toEqual(before);
});

test('a sport: search, duration wheel with an exact value, own kcal, edit, save as a training', async ({
  page,
}) => {
  await register(page);
  await page.goto('/exercise');
  // "Häufig" without history: every sport A to Z.
  await expect(page.getByText('Alle Sportarten')).toBeVisible();
  await searchTraining(page, 'lauf');
  await expect(page.getByRole('button', { name: 'Eigene Sportart „lauf“ anlegen' })).toBeVisible();
  await page.getByRole('link', { name: /^Laufen \/ Joggen/ }).click();
  await expect(page).toHaveURL(/\/sport\/running\?/);
  await expect(pageTitle(page, 'Laufen / Joggen')).toBeVisible();
  const duration = page.getByLabel('Dauer', { exact: true });
  const chips = page.getByRole('group', { name: 'Dauer Laufen / Joggen schnell wählen' });
  await expect(duration).toHaveValue('30');
  await expect(chips.getByRole('button', { name: '30 Min.' })).toHaveAttribute('aria-pressed', 'true');
  // The field takes any duration; no chip is chosen then.
  await duration.fill('47');
  await expect(chips.getByRole('button', { name: '30 Min.' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByLabel('Notiz (optional)').fill('Intervalle 6 × 400 m');
  // A value from the watch stays; the link takes the computed one again.
  await page.getByLabel('Verbrauch').fill('520');
  await expect(page.getByRole('button', { name: /^Berechneten Wert verwenden \(\d+ kcal\)$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();

  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const row = page.getByRole('link', { name: /^Laufen \/ Joggen/ });
  await expect(row).toContainText(/47 Min\. · Mittel · Intervalle 6 × 400 m/);
  await expect(row).toContainText('+520');
  // "N kcal" stands next to the card title (`Section meta`).
  await expect(
    page.locator('section', { has: page.getByRole('heading', { name: /^Training/ }) }).first(),
  ).toContainText('520 kcal');

  // Editing keeps the typed kcal when the duration changes, until the computed value is taken.
  await row.click();
  await expect(page).toHaveURL(/\/exercise-entry\//);
  await expect(page.getByLabel('Verbrauch')).toHaveValue('520');
  await page.getByLabel('Dauer', { exact: true }).fill('50');
  await expect(page.getByLabel('Verbrauch')).toHaveValue('520');
  await page.getByRole('button', { name: /^Berechneten Wert verwenden/ }).click();
  await expect(page.getByLabel('Verbrauch')).not.toHaveValue('520');
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByRole('link', { name: /^Laufen \/ Joggen/ })).toContainText(/50 Min\. · Mittel/);
  await expect(page.getByRole('link', { name: /^Laufen \/ Joggen/ })).not.toContainText('+520');

  // The save icon of the sport page makes a saved training of one activity; logged from there it carries its name.
  await page.goto('/exercise');
  await searchTraining(page, 'dehn');
  await page.getByRole('link', { name: /^Dehnen/ }).click();
  await pickFromPage(page, 'Als Training speichern', { how: 'tap' });
  const dialog = page.getByRole('dialog', { name: 'Training speichern' });
  await dialog.getByLabel('Name').fill('Abenddehnen');
  await dialog.getByRole('button', { name: 'Training speichern' }).click();
  await expect(page.getByText('Gespeichert als „Abenddehnen“')).toBeVisible();
  // Saved and equal to the page: nothing to save or update (plan 2026-12-koepfe-ein-menue, H2).
  await expect.poll(() => pageMenuItems(page)).toEqual(['Anpinnen']);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  // Logged from a saved training: a package of one activity.
  await expect(page.getByRole('link', { name: /^Abenddehnen/ })).toHaveAttribute(
    'href',
    /\/diary-training\//,
  );
  await expect(page.getByRole('button', { name: '1 Aktivität · 30 Min. von Abenddehnen' })).toBeVisible();

  // The search finds a saved training by its name and by its sport; "Kürzlich" lists what was logged.
  await page.goto('/exercise');
  await searchTraining(page, 'mobil');
  await expect(page.getByRole('link', { name: /Abenddehnen/ })).toBeVisible();
  await page.getByLabel('Sportart oder Training suchen').fill('');
  await expect(page).not.toHaveURL(/[?&]q=/);
  await page.getByRole('tab', { name: 'Kürzlich' }).click();
  await expect(page.getByRole('link', { name: /Abenddehnen.*1× eingetragen/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Laufen \/ Joggen.*1× eingetragen/ })).toBeVisible();

  // An own sport from the search: the dialog takes the typed name, then its page opens.
  await searchTraining(page, 'Paddeln');
  await page.getByRole('button', { name: 'Eigene Sportart „Paddeln“ anlegen' }).click();
  const custom = page.getByRole('dialog', { name: 'Eigene Sportart' });
  await expect(custom.getByLabel('Name')).toHaveValue('Paddeln');
  await custom.getByRole('button', { name: 'Speichern' }).click();
  await expect(pageTitle(page, 'Paddeln')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Mittel' })).toBeDisabled();
});

test('saved trainings with several activities: editor via the search, pin, log, change and update, package row', async ({
  page,
}) => {
  await register(page);
  await page.goto('/trainings');
  await expect(page.getByText('Noch keine Trainings')).toBeVisible();
  await page.getByRole('button', { name: 'Neues Training', exact: true }).click();
  await expect(pageTitle(page, 'Neues Training')).toBeVisible();
  const save = page.getByRole('button', { name: 'Speichern', exact: true });
  await expect(save).toBeDisabled();
  await rename(page, 'Gym-Besuch');
  // "Aktivität hinzufügen" is the training search with the training as target (only sports).
  for (const [query, sport] of [
    ['kraft', /^Krafttraining/],
    ['dehn', /^Dehnen/],
  ] as const) {
    await page.getByRole('button', { name: 'Aktivität hinzufügen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Aktivität hinzufügen' })).toBeVisible();
    await searchTraining(page, query, 'Sportart suchen');
    await page.getByRole('link', { name: sport }).click();
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(pageTitle(page, 'Gym-Besuch')).toBeVisible();
  }
  await expect(page.getByRole('button', { name: /^Krafttraining\s*30 Min/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Krafttraining entfernen' })).toBeEnabled();
  // The editor has no switch "Anpinnen" (plan 2026-12-anpinnen-wischen-suche, D10): pinning is the swipe and
  // the header pin of the pages that log.
  await save.click();
  await expect(page.getByText('„Gym-Besuch“ gespeichert', { exact: true })).toBeVisible();
  // Saving closes the editor, and back does not lead into it again.
  await expect(page).toHaveURL(/\/trainings$/);
  const listRow = page.getByRole('link', { name: /Gym-Besuch/ });
  await expect(listRow).toContainText('Krafttraining · Dehnen · 1 Std.');
  await expect(listRow.getByRole('img', { name: 'Training', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).not.toHaveURL(/\/trainings\//);

  // Logged from the training search: both activities as one row.
  await page.goto(`/exercise?date=${await appDay(page, 0)}`);
  await searchTraining(page, 'Gym');
  await page.getByRole('link', { name: /Gym-Besuch/ }).click();
  await page.getByRole('button', { name: /^Eintragen/ }).click();
  await expect(page.getByText('„Gym-Besuch“ eingetragen')).toBeVisible();
  // The package is the group row of a meal: only "2 Aktivitäten · 1 Std. ⌄" expands, the name opens its page.
  const pkgTitle = page.getByRole('link', { name: 'Gym-Besuch', exact: true });
  const toggle = page.getByRole('button', { name: '2 Aktivitäten · 1 Std. von Gym-Besuch' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page).not.toHaveURL(/diary-training/);
  const parts = page.getByRole('list', { name: 'Aktivitäten von Gym-Besuch' });
  await parts.getByRole('link', { name: /^Krafttraining/ }).click();
  await expect(pageTitle(page, 'Krafttraining')).toBeVisible();
  // A part of a package is no saved training of its own.
  await expect.poll(() => pageMenuItems(page)).not.toContain('Als Training speichern');
  await page.getByRole('button', { name: 'Zurück' }).click();
  // The open state lasts for the session, like a meal group's.
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  // A tap on the name opens the package page: a changed duration is taken over.
  await pkgTitle.click();
  await expect(page).toHaveURL(/\/diary-training\/[^/?]+\?date=/);
  await expect(pageTitle(page, 'Gym-Besuch')).toBeVisible();
  const apply = page.getByRole('button', { name: 'Änderungen übernehmen' });
  await expect(apply).toBeDisabled();
  await page.getByRole('textbox', { name: 'Dauer' }).fill('45');
  await apply.click();
  await expect(page.getByText(/^„.+“ geändert$/)).toBeVisible();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(
    page.getByRole('button', { name: '2 Aktivitäten · 1 Std. 15 Min. von Gym-Besuch' }),
  ).toBeVisible();

  // The trash on the page deletes the whole package, undo brings back both.
  await pkgTitle.click();
  await pickFromPage(page, 'Eintrag löschen', { how: 'tap' });
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByText('2 Aktivitäten · 1 Std. 15 Min.')).toHaveCount(0);
  await page
    .locator('[data-sonner-toast]', { hasText: '„Gym-Besuch“ gelöscht' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(page.getByText('2 Aktivitäten · 1 Std. 15 Min.')).toBeVisible();

  // Swipe deletes the package as a whole too, undo brings back both.
  await swipeLeft(page, pkgTitle);
  await page.getByRole('button', { name: 'Gym-Besuch löschen' }).click();
  await expect(page.getByText('2 Aktivitäten · 1 Std. 15 Min.')).toHaveCount(0);
  await page
    .locator('[data-sonner-toast]', { hasText: '„Gym-Besuch“ gelöscht' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(page.getByText('2 Aktivitäten · 1 Std. 15 Min.')).toBeVisible();

  // The package (45 and 30 minutes) differs from its saved training (30 and 30): the head offers the update
  // and a new training; equal again, nothing is offered.
  await pkgTitle.click();
  await expect
    .poll(() => pageMenuItems(page))
    .toEqual(['„Gym-Besuch“ aktualisieren', 'Als neues Training speichern', 'Anpinnen', 'Eintrag löschen']);
  await page.getByRole('textbox', { name: 'Dauer' }).fill('30');
  await expect.poll(() => pageMenuItems(page)).toEqual(['Anpinnen', 'Eintrag löschen']);
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByRole('button', { name: '2 Aktivitäten · 1 Std. von Gym-Besuch' })).toBeVisible();

  // The package gets its own name by a tap on the title (H4-b), like a meal group; the saved training
  // keeps its name. Back to the saved name, the package follows the training again.
  await pkgTitle.click();
  await rename(page, 'Beintag am Montag');
  await expect.poll(() => shownName(page)).toBe('Beintag am Montag');
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const ownName = page.getByRole('link', { name: 'Beintag am Montag', exact: true });
  await expect(ownName).toBeVisible();
  await ownName.click();
  await rename(page, 'Gym-Besuch');
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(pkgTitle).toBeVisible();

  // "Training eintragen" of the saved training: its saved values, a change is for this entry only (no save icon,
  // plan D1: "Bearbeiten" changes the saved training).
  await page.goto('/exercise');
  await page.getByRole('link', { name: /Gym-Besuch/ }).click();
  await expect(page).toHaveURL(/\/trainings\/[^/?]+\?date=/);
  // The head's ⋯ (as on "Meal eintragen") pins the saved training (D11); pinned, the item reads "Lösen".
  await expect.poll(() => pageMenuItems(page)).toEqual(['Bearbeiten', 'Anpinnen']);
  await pickFromPage(page, 'Anpinnen', { how: 'tap' });
  await expect(page.getByText('„Gym-Besuch“ angepinnt', { exact: true })).toBeVisible();
  await expect.poll(() => pageMenuItems(page)).toEqual(['Bearbeiten', 'Lösen']);
  // A duration between the chips goes into the field.
  await expect(page.getByRole('group', { name: 'Dauer Krafttraining schnell wählen' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Dauer' }).fill('25');
  await expect(page.getByText(/Aktivitäten\s*55 Min\./)).toBeVisible();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByRole('button', { name: '2 Aktivitäten · 55 Min. von Gym-Besuch' })).toBeVisible();

  // Pinned: the mark before the name on /trainings and first in the search's "Häufig".
  await page.goto('/trainings');
  await expect(page.getByRole('link', { name: /Gym-Besuch/ }).locator('[data-pin-mark]')).toBeVisible();
  await page.goto('/exercise');
  await expect(page.locator('main li').first()).toContainText('Gym-Besuch');

  // Delete from the editor, then restore from the trash.
  await page.goto('/trainings');
  await page.getByRole('link', { name: /Gym-Besuch/ }).click();
  await pickFromPage(page, 'Training löschen', { how: 'tap' });
  await expect(page).toHaveURL(/\/trainings$/);
  await page.goto('/settings/trash');
  const trashRow = page.getByRole('listitem').filter({ hasText: 'Gym-Besuch' });
  // The change on "Training eintragen" was for that entry only: the saved training keeps 30 and 30 minutes.
  await expect(trashRow.getByText('Krafttraining · Dehnen · 1 Std.', { exact: true })).toBeVisible();
  await expect(trashRow.getByText(/^gelöscht am/)).toBeVisible();
  await page.getByRole('button', { name: 'Gym-Besuch wiederherstellen' }).click();
  await expect(page.getByText('„Gym-Besuch“ wiederhergestellt', { exact: true })).toBeVisible();
});

test('the photo of a saved training: pick in the editor, save, then search, /trainings, log view, diary, trash', async ({
  page,
}) => {
  await register(page);
  await page.goto('/trainings');
  await page.getByRole('button', { name: 'Neues Training', exact: true }).click();
  // The photo card comes first, as in the meal editor: the two tiles while there is none.
  await expect(page.getByRole('button', { name: 'Foto aufnehmen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aus Mediathek' })).toBeVisible();
  await rename(page, 'Beintag');
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  const editorPhoto = page.getByRole('img', { name: 'Foto von Beintag' });
  await expect(editorPhoto).toBeVisible();
  await expect(page.getByRole('button', { name: 'Foto ändern' })).toBeVisible();
  // The picked photo waits in the draft and survives the way through the search.
  await page.getByRole('button', { name: 'Aktivität hinzufügen' }).click();
  await searchTraining(page, 'kraft', 'Sportart suchen');
  await page.getByRole('link', { name: /^Krafttraining/ }).click();
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(pageTitle(page, 'Beintag')).toBeVisible();
  await expect(editorPhoto).toBeVisible();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('„Beintag“ gespeichert', { exact: true })).toBeVisible();

  // /trainings: the photo in place of the dumbbell.
  await expect(page).toHaveURL(/\/trainings$/);
  const listRow = page.getByRole('link', { name: /Beintag/ });
  await expect(listRow.locator('img[alt="Training"]')).toBeVisible();

  // The sync engine uploads the photo before the record that names it.
  const server = () =>
    page.evaluate(async () => {
      const r = await fetch('/api/sync/pull?since=0');
      const t = (await r.json()).changes.find(
        (c: { table: string; data: { name: string } }) =>
          c.table === 'exerciseTemplates' && c.data.name === 'Beintag',
      )?.data as { photoId: string | null } | undefined;
      if (!t?.photoId) return null;
      return (await fetch(`/api/photos/${t.photoId}`)).status;
    });
  await expect.poll(server, { timeout: 15_000 }).toBe(200);

  // The training search shows it too, and "Training eintragen" has it on top as "Meal eintragen".
  await page.goto(`/exercise?date=${await appDay(page, 0)}`);
  await searchTraining(page, 'Bein');
  const searchRow = page.getByRole('link', { name: /Beintag/ });
  await expect(searchRow.locator('img[alt="Training"]')).toBeVisible();
  await searchRow.click();
  await expect(page.locator('main section').first().locator('img[alt="Foto von Beintag"]')).toBeVisible();
  await page.getByRole('button', { name: /^Eintragen/ }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);

  // The diary row of the logged training shows the photo it was logged with before its title.
  const diaryRow = page.locator('li', { hasText: 'Beintag' }).first();
  await expect(diaryRow.locator('img')).toBeVisible();

  // Deleted, the trash row shows the photo; restored, it is back on /trainings.
  await page.goto('/trainings');
  await listRow.click();
  await pickFromPage(page, 'Training löschen', { how: 'tap' });
  await expect(page).toHaveURL(/\/trainings$/);
  await page.goto('/settings/trash');
  const trashRow = page.getByRole('listitem').filter({ hasText: 'Beintag' });
  await expect(trashRow.locator('img')).toBeVisible();
  await page.getByRole('button', { name: 'Beintag wiederherstellen' }).click();
  await expect(page.getByText('„Beintag“ wiederhergestellt', { exact: true })).toBeVisible();

  // Removed in the editor: the placeholder again everywhere.
  await page.goto('/trainings');
  await listRow.click();
  await page.getByRole('button', { name: 'Foto entfernen' }).click();
  await expect(page.getByRole('button', { name: 'Foto aufnehmen' })).toBeVisible();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page).toHaveURL(/\/trainings$/);
  await expect(listRow.getByRole('img', { name: 'Training', exact: true })).toBeVisible();
  await expect(listRow.locator('img')).toHaveCount(0);

  // What is logged is logged: the diary keeps the photo, also after the training is deleted and a reload.
  await page.goto('/');
  await expect(diaryRow.locator('img')).toBeVisible();
  await page.goto('/trainings');
  await listRow.click();
  await pickFromPage(page, 'Training löschen', { how: 'tap' });
  await expect(page).toHaveURL(/\/trainings$/);
  await page.goto('/');
  await expect(diaryRow.locator('img')).toBeVisible();
  await page.reload();
  await expect(diaryRow.locator('img')).toBeVisible();
});

test('the photos of a logged training: add on its page, save, reload, remove; the saved training stays', async ({
  page,
}) => {
  await register(page);
  await page.goto('/exercise');
  await searchTraining(page, 'dehn');
  await page.getByRole('link', { name: /^Dehnen/ }).tap();
  await pickFromPage(page, 'Als Training speichern', { how: 'tap' });
  const dialog = page.getByRole('dialog', { name: 'Training speichern' });
  await dialog.getByLabel('Name').fill('Abenddehnen');
  await dialog.getByRole('button', { name: 'Training speichern' }).tap();
  await expect(page.getByText('Gespeichert als „Abenddehnen“')).toBeVisible();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const title = page.getByRole('link', { name: 'Abenddehnen', exact: true });
  const row = page.getByRole('listitem').filter({ has: title });
  await expect(title).toBeVisible();
  await expect(row.locator('img')).toHaveCount(0);

  // Without a photo the dashed button, as on the page of a meal group; a photo waits in the draft as "Neu".
  await title.tap();
  await expect(page).toHaveURL(/\/diary-training\//);
  const add = page.getByRole('button', { name: 'Foto aufnehmen oder wählen' });
  const apply = page.getByRole('button', { name: 'Änderungen übernehmen' });
  const shown = page.getByRole('button', { name: /^Foto \d anzeigen$/ });
  const big = page.getByRole('img', { name: 'Foto von Abenddehnen' });
  const addPhoto = async (file: string) => {
    await add.tap();
    const sheet = page.getByRole('dialog', { name: 'Foto aufnehmen oder wählen' });
    await sheet.locator('input[type=file]').setInputFiles(file);
    // A click, not a tap (see "Analysieren" below).
    await sheet.getByRole('button', { name: 'Hinzufügen (1 Foto)' }).click();
    await expect(sheet).toHaveCount(0);
  };
  await expect(apply).toBeDisabled();
  await addPhoto('public/pwa-192x192.png');
  await expect(shown).toHaveCount(1);
  await expect(page.locator('span.pointer-events-none', { hasText: /^Neu$/ })).toBeVisible();
  // The draft survives a reload, a second photo joins it.
  await page.reload();
  await expect(shown).toHaveCount(1);
  await expect(big).toBeVisible();
  await addPhoto('public/pwa-512x512.png');
  await expect(shown).toHaveCount(2);
  await apply.tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(row.getByLabel('2 Fotos')).toBeVisible();

  // Stored: there after a reload, uploaded for the other devices, and only on the logged training.
  const lists = () =>
    page.evaluate(async () => {
      const { changes } = await (await fetch('/api/sync/pull?since=0')).json();
      const of = (table: string) =>
        (changes as { table: string; data: { photoIds?: string[]; photoId?: string | null } }[])
          .filter((c) => c.table === table)
          .map((c) => c.data);
      const ids = of('exerciseEntries').at(-1)?.photoIds ?? [];
      const status = await Promise.all(ids.map(async (id) => (await fetch(`/api/photos/${id}`)).status));
      return { status, saved: of('exerciseTemplates').map((t) => t.photoId ?? null) };
    });
  await expect.poll(lists, { timeout: 15_000 }).toEqual({ status: [200, 200], saved: [null] });
  await page.reload();
  await expect(row.locator('img').first()).toBeVisible();
  await title.tap();
  await expect(shown).toHaveCount(2);
  await expect(apply).toBeDisabled();

  // A tap on the X removes one from the draft; discarding brings it back.
  await page.getByRole('button', { name: 'Foto 1 entfernen' }).tap();
  await expect(shown).toHaveCount(1);
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await page
    .getByRole('dialog', { name: 'Änderungen verwerfen?' })
    .getByRole('button', { name: 'Verwerfen', exact: true })
    .tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await title.tap();
  await expect(shown).toHaveCount(2);

  // Both removed: no photo any more, also after a reload.
  await page.getByRole('button', { name: 'Foto 1 entfernen' }).tap();
  await expect(shown).toHaveCount(1);
  await page.getByRole('button', { name: 'Foto 1 entfernen' }).tap();
  await expect(shown).toHaveCount(0);
  await expect(add).toBeVisible();
  await apply.tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(title).toBeVisible();
  await expect(row.locator('img')).toHaveCount(0);
  await page.reload();
  await expect(title).toBeVisible();
  await expect(row.locator('img')).toHaveCount(0);
  await expect.poll(lists, { timeout: 15_000 }).toEqual({ status: [], saved: [null] });
});

test('der Papierkorb nimmt eine Aktivität aus dem Eintrag, Rückgängig holt sie zurück', async ({ page }) => {
  await register(page);
  await page.goto('/trainings');
  await page.getByRole('button', { name: 'Neues Training', exact: true }).click();
  await rename(page, 'Zirkel');
  for (const [query, sport] of [
    ['kraft', /^Krafttraining/],
    ['dehn', /^Dehnen/],
  ] as const) {
    await page.getByRole('button', { name: 'Aktivität hinzufügen' }).click();
    await searchTraining(page, query, 'Sportart suchen');
    await page.getByRole('link', { name: sport }).click();
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(pageTitle(page, 'Zirkel')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page).toHaveURL(/\/trainings$/);

  await page.goto('/exercise');
  await searchTraining(page, 'zirkel');
  await page.getByRole('link', { name: /^(Angepinntes )?Training Zirkel\b/ }).click();
  await expect(pageTitle(page, 'Zirkel')).toBeVisible();
  const strength = page.getByRole('button', { name: /^Krafttraining.* entfernen$/ });
  const stretch = page.getByRole('button', { name: /^Dehnen.* entfernen$/ });
  await expect(stretch).toBeVisible();
  await stretch.click();
  await expect(stretch).toHaveCount(0);
  await expect(page.getByText(/^„Dehnen.*“ entfernt$/)).toBeVisible();
  // The last activity can go too: the list is empty, the page stays, logging and saving wait.
  const logTraining = page.getByRole('button', { name: 'Eintragen', exact: true });
  await strength.click();
  await expect(strength).toHaveCount(0);
  await expect(page.getByText(/^„Krafttraining.*“ entfernt$/)).toBeVisible();
  await expect(pageTitle(page, 'Zirkel')).toBeVisible();
  await expect(logTraining).toHaveText('Eintragen');
  await expect(logTraining).toBeDisabled();
  for (const sport of ['Krafttraining', 'Dehnen'])
    await page
      .locator('[data-sonner-toast]', { hasText: new RegExp(`^„${sport}.*“ entfernt`) })
      .getByRole('button', { name: 'Rückgängig' })
      .click();
  await expect(stretch).toBeVisible();
  await expect(strength).toBeVisible();
  await expect(logTraining).toBeEnabled();
  // Logged with both: one package of two activities.
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByRole('button', { name: /^2 Aktivitäten · .+ von Zirkel$/ })).toBeVisible();

  // "Aktivität hinzufügen" on the package page: the way of the editor (search with only sports, the sport
  // page's "Hinzufügen"), back on the page with the new activity open; taken over, the package has three.
  await page.getByRole('link', { name: 'Zirkel', exact: true }).click();
  await expect(page).toHaveURL(/\/diary-training\/[^/?]+\?date=/);
  await page.getByRole('button', { name: 'Aktivität hinzufügen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Aktivität hinzufügen' })).toBeVisible();
  await searchTraining(page, 'lauf', 'Sportart suchen');
  await page.getByRole('link', { name: /^Laufen/ }).click();
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page).toHaveURL(/\/diary-training\/[^/?]+\?date=/);
  await expect(pageTitle(page, 'Zirkel')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Laufen.*Min./ })).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page.getByText(/^„.+“ geändert$/)).toBeVisible();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByRole('button', { name: '3 Aktivitäten · 1 Std. 30 Min. von Zirkel' })).toBeVisible();
});

test('swipe to delete a diary entry with undo, the date opens the calendar', async ({ page }) => {
  await register(page);
  await page.goto('/photo?form=1&meal=0');
  await page.getByLabel('Was hast du gegessen?').fill('Croissant');
  await page.getByLabel('Kalorien').fill('230');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText('Croissant')).toBeVisible();

  // A plain tap still opens the entry; a swipe reveals the delete button instead.
  await swipeLeft(page, 'Croissant');
  await expect(page).not.toHaveURL(/quick-add/);
  await page.getByRole('button', { name: 'Croissant löschen' }).click();
  await expect(page.getByText('Croissant', { exact: true })).toHaveCount(0);
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'gelöscht' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(page.getByText('Croissant', { exact: true })).toBeVisible();

  // No separate calendar button and no date field: the date itself opens the calendar (calendar.spec.ts).
  await expect(page.locator('header input')).toHaveCount(0);
  await page.getByRole('link', { name: /^Heute\b.*Kalender$/ }).click();
  await expect(page).toHaveURL(/\/calendar(\?|$)/);
});

test('add menu: weight, food (highlighted, middle), training; the food page leads to form and search', async ({
  page,
}) => {
  await register(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Eintragen', exact: true });
  await expect(sheet.getByRole('button')).toHaveText([
    'Gewicht eintragen',
    'Essen eintragen',
    'Training eintragen',
  ]);
  const food = sheet.getByRole('button', { name: 'Essen eintragen' });
  const training = sheet.getByRole('button', { name: 'Training eintragen' });
  const bg = (el: Locator) => el.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await bg(food)).not.toBe(await bg(training));
  await training.click();
  await expect(page).toHaveURL(/\/exercise/);
  await expect(page.getByRole('heading', { level: 1, name: 'Eintragen' })).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await sheet.getByRole('button', { name: 'Essen eintragen' }).click();
  await expect(page).toHaveURL(/\/photo\?/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Eintragen');
  // No header icons; under the camera "Eingeben" (left) and "Suchen" (right).
  await expect(page.getByRole('banner').getByRole('link')).toHaveCount(0);
  const type = page.getByRole('button', { name: 'Eingeben' });
  expect((await type.boundingBox())!.x).toBeLessThan(
    (await page.getByRole('link', { name: 'Suchen' }).boundingBox())!.x,
  );
  // The form is a step of its own: back returns to the camera.
  await type.click();
  await expect(page).toHaveURL(/\/photo\?.*form=true/);
  await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/photo\?(?!.*form=)/);
  await expect(type).toBeVisible();
  // The search is a page of its own: back returns to the food page, once more to the diary.
  await page.getByRole('link', { name: 'Suchen' }).click();
  await expect(page).toHaveURL(/\/add\?/);
  await expect(page.getByRole('link', { name: 'Foto oder Barcode' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/photo\?/);
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);

  // Without a chosen meal the next entry goes where the last one went (for 20 minutes), whatever the
  // clock says: two different meals, so at least one of them is not the meal of this hour.
  for (const [meal, name] of [
    [3, 'Nüsse'],
    [0, 'Kaffee'],
  ] as const) {
    await quickAdd(page, meal, name, '100');
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await sheet.getByRole('button', { name: 'Essen eintragen' }).click();
    await expect(page).toHaveURL(new RegExp(`/photo\\?.*meal=${meal}`));
    // Today: the form names no day.
    await expect(page.getByText(/^(Gestern|Morgen), /)).toHaveCount(0);
  }
  // "Essen eintragen" of a meal always wins.
  await quickAdd(page, 1, 'Suppe', '100');
  await page.goto('/');
  await addFoodTo(page, 'Mittagessen', { how: 'tap' });
  await expect(page).toHaveURL(/\/photo\?.*meal=1/);
});

test('add menu stays compact on a desktop screen', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  });
  const page = await context.newPage();
  await register(page);
  await page.goto('/');
  // (exact: the meal cards have "Zu … hinzufügen" buttons as well)
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Eintragen', exact: true });
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(460);
  expect(box.height).toBeLessThan(450);
  expect(Math.abs(box.x + box.width / 2 - 720)).toBeLessThan(4);
  await context.close();
});

async function quickAdd(page: Page, meal: number, name: string, kcal: string) {
  // "Eingeben" on the food page: a text and calories make a quick entry named after the text.
  await page.goto(`/photo?form=1&meal=${meal}`);
  await page.getByLabel('Was hast du gegessen?').fill(name);
  await page.getByLabel('Kalorien').fill(kcal);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

test('an empty day offers the next meal; "Essen eintragen" of a meal opens the food page for that meal', async ({
  page,
}) => {
  await register(page);
  await page.goto('/');
  // One card for the next meal, nothing to do on it but logging: its ⋯ holds "Essen eintragen" alone.
  await page.getByRole('button', { name: 'Aktionen für Frühstück' }).tap();
  expect(await menuItems(page)).toEqual(['Essen eintragen']);
  await page.getByRole('menuitem', { name: 'Essen eintragen' }).tap();
  await expect(page).toHaveURL(/\/photo\?.*dm=new/);
  await page.goto('/');
  await mealCard(page, 'Frühstück').getByRole('link', { name: 'Essen eintragen', exact: true }).click();
  await expect(page).toHaveURL(/\/photo\?.*dm=new/);

  await quickAdd(page, 1, 'Suppe', '100');
  await page.getByRole('button', { name: 'Aktionen für Mittagessen' }).tap();
  expect(await menuItems(page)).toEqual([
    'Essen eintragen',
    'Kopieren',
    'Als Meal speichern',
    'Mahlzeit löschen',
  ]);
  for (const name of ['Kopieren', 'Als Meal speichern', 'Mahlzeit löschen'])
    await expect(page.getByRole('menuitem', { name })).toBeEnabled();
  await page.getByRole('menuitem', { name: 'Essen eintragen' }).tap();
  await expect(page).toHaveURL(/\/photo\?.*meal=1/);
  await expect(page.getByRole('button', { name: 'Mahlzeit: Mittagessen' })).toBeVisible();

  // The same item on the meal's own page; a meal the day does not have has no page.
  await page.goto('/diary-meal?meal=1');
  await addFoodTo(page, 'Mittagessen', { how: 'tap' });
  await expect(page).toHaveURL(/\/photo\?.*meal=1/);
  await page.goto('/diary-meal?meal=3');
  await expect(page.getByText('Mahlzeit nicht gefunden')).toBeVisible();
});

test('back means the page before: the diary keeps its place, shows the new entry, never reopens a form', async ({
  page,
}) => {
  await register(page);
  for (const meal of [0, 1])
    for (const n of [1, 2, 3, 4, 5]) await quickAdd(page, meal, `Happen ${meal}${n}`, '100');
  await quickAdd(page, 2, 'Tee', '5');
  // A clean history inside the app: "Mehr", then the diary.
  await page.goto('/more');
  await page.getByRole('link', { name: 'Tagebuch' }).click();
  await expect(page.getByText('Happen 15', { exact: true })).toBeVisible();
  const scrollY = () => page.evaluate(() => window.scrollY);
  const more = page.getByRole('button', { name: 'Aktionen für Abendessen' });
  await more.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const y = await scrollY();
  expect(y).toBeGreaterThan(300);

  // (b) "Essen eintragen" of the meal's ⋯, search, then back twice: every step is the page before, the
  // diary stands where it stood.
  await addFoodTo(page, 'Abendessen', { how: 'tap' });
  await expect(page).toHaveURL(/\/photo\?.*meal=2/);
  await page.getByRole('link', { name: 'Suchen' }).click();
  await expect(page).toHaveURL(/\/add\?/);
  await page.goBack();
  await expect(page).toHaveURL(/\/photo\?/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Happen 15', { exact: true })).toBeVisible();
  await expect.poll(scrollY).toBeGreaterThan(y - 3);
  expect(await scrollY()).toBeLessThan(y + 3);

  // (a) "Essen eintragen", search, food page, log: the diary is back at the old place with the new entry on
  // the screen (it was there already, so nothing moved).
  await addFoodTo(page, 'Abendessen', { how: 'tap' });
  await page.getByRole('link', { name: 'Suchen' }).click();
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).click();
  await expect(page).toHaveURL(/\/food\//);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  const oats = mealCard(page, 'Abendessen').getByText('Hafer Flocken', { exact: true });
  await expect(oats).toBeInViewport({ ratio: 1 });
  await expect.poll(scrollY).toBeGreaterThan(y - 3);
  expect(await scrollY()).toBeLessThan(y + 3);
  // Search, food page and camera are gone from the history: back leaves the diary.
  await page.goBack();
  await expect(page).toHaveURL(/\/more$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/$/);

  // (c) Open the entry and delete it: back to the diary, and "back" does not show the deleted entry.
  await mealCard(page, 'Abendessen').getByText('Hafer Flocken', { exact: true }).click();
  await expect(page).toHaveURL(/\/entry\//);
  await pickFromPage(page, 'Eintrag löschen', { how: 'tap' });
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('„Hafer Flocken“ gelöscht')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/more$/);

  // Changing an entry returns to the diary it was opened from as well, at the same place.
  await page.goForward();
  await expect(page.getByText('Happen 15', { exact: true })).toBeVisible();
  await page.getByText('Happen 15', { exact: true }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const y2 = await scrollY();
  await page.getByText('Happen 15', { exact: true }).click();
  await expect(page).toHaveURL(/quick-add/);
  await page.getByLabel('Kalorien').fill('120');
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page.getByText(/^„.+“ geändert$/)).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(scrollY).toBeGreaterThan(y2 - 3);
  await page.goBack();
  await expect(page).toHaveURL(/\/more$/);

  // A flow that did not start on the diary (deep link): the diary replaces the form and scrolls to
  // the new entry, which is far below the top.
  await page.goto('/add?meal=3');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Snacks').getByText('Hafer Flocken', { exact: true })).toBeInViewport({
    ratio: 1,
  });
  expect(await scrollY()).toBeGreaterThan(300);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/food\//);
});

test('an expanded meal group stays open after visiting one of its entries', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Beeren', '50');
  await saveDiaryMeal(page, 'Frühstück', 'Bowl');
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const group = mealCard(page, 'Mittagessen').getByRole('button', { name: /^[^„]*Bowl/ });
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('list', { name: 'Zutaten von Bowl' }).getByText('Beeren').click();
  await expect(page).toHaveURL(/quick-add/);
  await page.goBack();
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('list', { name: 'Zutaten von Bowl' })).toBeVisible();
});

test('a diary group: the row opens its editor, the chevron expands, the saved meal stays', async ({
  page,
}) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Beeren', '50');
  await saveDiaryMeal(page, 'Frühstück', 'Bowl');
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const lunch = mealCard(page, 'Mittagessen');

  // Only the chevron expands; the page stays.
  const toggle = lunch.getByRole('button', { name: '2 Zutaten von Bowl' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('list', { name: 'Zutaten von Bowl' })).toBeVisible();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  // The row opens the editor of this entry.
  await lunch.getByRole('link', { name: 'Bowl', exact: true }).click();
  await expect(page).toHaveURL(/\/diary-group\/.+date=/);
  await expect(pageTitle(page, 'Bowl')).toBeVisible();
  const apply = page.getByRole('button', { name: 'Änderungen übernehmen' });
  await expect(apply).toBeDisabled();
  await rename(page, 'Große Bowl');
  await page.getByLabel('Menge', { exact: true }).first().fill('2');
  await expect(apply).toBeEnabled();

  // Adding an ingredient goes through the search and back into the editor (device draft).
  await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
  await expect(page).toHaveURL(/\/add\?.*into=group/);
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hinzufügen' })).toBeVisible();
  await page.getByLabel('Menge', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page).toHaveURL(/\/diary-group\//);
  await expect(page.getByText('Hafer Flocken', { exact: true })).toBeVisible();
  await expect.poll(() => shownName(page)).toBe('Große Bowl');

  // Leaving with changes asks first.
  await page.getByRole('button', { name: 'Zurück' }).click();
  const discard = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  await expect(discard).toContainText('Wenn du die Änderungen nicht übernimmst');
  await discard.getByRole('button', { name: 'Weiter bearbeiten' }).click();

  await apply.click();
  await expect(page.getByText(/^„.+“ geändert$/)).toBeVisible();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const renamed = lunch.getByRole('link', { name: 'Große Bowl', exact: true });
  await expect(renamed).toBeVisible();
  await expect(lunch.getByRole('button', { name: '3 Zutaten von Große Bowl' })).toBeVisible();
  // Joghurt twice (300) + Beeren (50) + 50 g Hafer Flocken (174).
  await expect(
    lunch.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Große Bowl', exact: true }) }),
  ).toContainText('524');

  // The saved meal is unchanged.
  await page.goto('/meals');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await expect.poll(() => shownName(page)).toBe('Bowl');
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('1');
  await expect(page.getByText('Hafer Flocken', { exact: true })).toHaveCount(0);
});

test('a diary group without a photo: "Analysieren" in its ⋯ takes a photo, the result waits in the draft', async ({
  page,
}) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  let analyses = 0;
  await page.route('**/api/ai/analyze', (r) => {
    analyses++;
    const id = 'bls:R';
    return r.fulfill({
      json: {
        analysisId: '00000000-0000-7000-8000-0000000000a1',
        dishName: 'Reis mit Hähnchen',
        items: [
          {
            name: 'Reis gekocht',
            grams: 200,
            confidence: 'high',
            preparation: null,
            packaged: false,
            searchTerms: [],
            candidates: [
              {
                food: {
                  id,
                  source: 'bls',
                  sourceId: id,
                  name: 'Reis gekocht',
                  nameEn: null,
                  brand: null,
                  group: null,
                  unit: 'g',
                  nutrients: { ENERCC: 130, PROT625: 3, CHO: 28, FAT: 0.3 },
                  portions: [],
                },
                score: 1,
              },
            ],
          },
        ],
        notes: null,
        model: 'claude-opus-5-5',
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      },
    });
  });
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Beeren', '50');
  await saveDiaryMeal(page, 'Frühstück', 'Bowl');
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const lunch = mealCard(page, 'Mittagessen');
  await lunch.getByRole('link', { name: 'Bowl', exact: true }).click();
  await expect(page).toHaveURL(/\/diary-group\//);

  // Always in the ⋯ (H3), first; without a photo it opens the photo sheet with the camera flow's word.
  await expect.poll(() => pageMenuItems(page)).toContain('Analysieren');
  await pickFromPage(page, 'Analysieren', { how: 'tap' });
  const sheet = page.getByRole('dialog', { name: 'Foto aufnehmen oder wählen' });
  await sheet.locator('input[type=file]').setInputFiles('public/pwa-192x192.png');
  // A click, not a tap: the footer button has no touch behaviour of its own, and a synthetic tap on a
  // busy machine can arrive as a long press (focus, no click), which left the sheet open in CI.
  await sheet.getByRole('button', { name: 'Analysieren (1 Foto)' }).click();
  await expect(sheet).toHaveCount(0);

  // The result replaces the ingredients in the draft; the name stays; nothing is stored yet.
  await expect(page.getByText('Reis gekocht', { exact: true })).toBeVisible();
  await expect(page.getByText('Joghurt', { exact: true })).toHaveCount(0);
  expect(analyses).toBe(1);
  await expect.poll(() => shownName(page)).toBe('Bowl');
  await expect.poll(() => pageMenuItems(page)).toContain('Neu analysieren');
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page
    .getByRole('dialog', { name: 'Änderungen verwerfen?' })
    .getByRole('button', { name: 'Weiter bearbeiten' })
    .click();
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  // 200 g rice at 130 kcal per 100 g, with the photo on the row.
  const row = lunch
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: 'Bowl', exact: true }) });
  await expect(row).toContainText('260');
  await expect(row.locator('img').first()).toBeVisible();
});

test('drag an entry to another meal, with undo', async ({ page }) => {
  await register(page);
  await quickAdd(page, 1, 'Suppe', '200');
  await quickAdd(page, 0, 'Banane', '105');
  const row = page.getByText('Banane', { exact: true });
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const from = (await row.boundingBox())!;
  const target = (await mealCard(page, 'Mittagessen').boundingBox())!;

  // Long press (300 ms) lifts the row, then it follows the pointer to the other meal.
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      from.x + 20,
      from.y + from.height / 2 + ((target.y + target.height / 2 - from.y - from.height / 2) * i) / steps,
    );
  }
  await expect(mealCard(page, 'Mittagessen')).toHaveClass(/ring-2/);
  await page.mouse.up();

  await expect(page.getByText('„Banane“ zu Mittagessen verschoben', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Mittagessen').getByText('Banane', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Frühstück').getByText('Banane', { exact: true })).toHaveCount(0);
  // The drop did not open the entry, and no delete button was revealed on the way.
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  // (the closed delete button is aria-hidden, so it is found by its label, not its role)
  await expect(page.locator('button[aria-label="Banane löschen"]')).toHaveAttribute('tabindex', '-1');

  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'zu Mittagessen verschoben' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(mealCard(page, 'Frühstück').getByText('Banane', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Mittagessen').getByText('Banane', { exact: true })).toHaveCount(0);

  // A quick swipe is still a delete gesture, not a drag.
  await swipeLeft(page, 'Banane');
  await expect(page.getByRole('button', { name: 'Banane löschen' })).toHaveAttribute('tabindex', '0');
});

test('touch: long press drags a whole saved meal to another meal', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Beeren', '50');
  await quickAdd(page, 3, 'Nüsse', '100');
  await saveDiaryMeal(page, 'Frühstück', 'Bowl');
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const group = mealCard(page, 'Mittagessen').getByRole('button', { name: /^[^„]*Bowl/ });
  await expect(group).toBeVisible();

  // Real touch events (CDP): the touch sensor is what iOS uses.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await group.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const from = (await group.boundingBox())!;
  const target = (await mealCard(page, 'Snacks').boundingBox())!;
  const x = from.x + 40;
  const y0 = from.y + from.height / 2;
  const y1 = Math.min(target.y + 30, page.viewportSize()!.height - 10);
  await touch('touchStart', x, y0);
  await page.waitForTimeout(450);
  for (let i = 1; i <= 10; i++) await touch('touchMove', x, y0 + ((y1 - y0) * i) / 10);
  await touch('touchEnd');

  await expect(page.getByText('„Bowl“ zu Snacks verschoben', { exact: true })).toBeVisible();
  const moved = mealCard(page, 'Snacks').getByRole('button', { name: /^[^„]*Bowl/ });
  await expect(moved).toBeVisible();
  // Both ingredients moved as one row; the drop did not expand the group.
  await expect(moved).toHaveAttribute('aria-expanded', 'false');
  await expect(moved).toContainText('2 Zutaten');
  await expect(mealCard(page, 'Mittagessen').getByRole('button', { name: /^[^„]*Bowl/ })).toHaveCount(0);
  // The single entries in breakfast stayed where they were.
  await expect(mealCard(page, 'Frühstück').getByText('Joghurt', { exact: true })).toBeVisible();
});

test('weight: measuring tape snaps to 0,05 kg, exact value with two decimals', async ({ page }) => {
  await register(page);
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  // The dialog sits at the top, not in the middle.
  expect((await dialog.boundingBox())!.y).toBeLessThan(40);
  await expect(dialog.getByRole('button', { name: /kg (weniger|mehr)/ })).toHaveCount(0);
  await dialog.getByLabel('Genauer Wert').fill('84,5');
  await dialog.getByRole('button', { name: 'Eintragen' }).click();
  await expect(page.getByText('84,5 kg eingetragen')).toBeVisible();

  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const tape = dialog.getByRole('slider', { name: 'Gewicht in Kilogramm' });
  await expect(tape).toHaveAttribute('aria-valuenow', '84.5');
  await expect(dialog.getByLabel('Genauer Wert')).toHaveValue('84,50');
  await expect(dialog.locator('output')).toHaveText('84,50');
  await tape.focus();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('output')).toHaveText('84,55');
  await expect(dialog.getByLabel('Genauer Wert')).toHaveValue('84,55');

  // Dragging: half the width is half a kilogram (±0,5 kg visible by default); always on the raster.
  const box = (await tape.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.75, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 5 });
  await page.mouse.move(box.x + box.width * 0.25 - 3, y, { steps: 5 });
  await page.mouse.up();
  const after = Number(await tape.getAttribute('aria-valuenow'));
  expect(after).toBeGreaterThan(85.0);
  expect(after).toBeLessThan(85.2);
  expect(Math.round(after * 100) % 5).toBe(0);

  // Off the raster is fine when typed; out of range is not.
  await dialog.getByLabel('Genauer Wert').fill('84,37');
  await expect(dialog.locator('output')).toHaveText('84,37');
  await dialog.getByLabel('Genauer Wert').fill('500');
  await expect(dialog.getByText('Zwischen 20 und 400 kg')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Eintragen' })).toBeDisabled();
  await dialog.getByLabel('Genauer Wert').fill('84,3');
  await dialog.getByLabel('Genauer Wert').blur();
  await expect(dialog.getByLabel('Genauer Wert')).toHaveValue('84,30');
  await dialog.getByRole('button', { name: 'Eintragen' }).click();
  // The day had a weight: the toast names both.
  await expect(page.getByText('Gewicht von 84,5 auf 84,3 kg geändert')).toBeVisible();
});

test('dialog scrolls its middle part on a short screen, the buttons stay visible', async ({ page }) => {
  await register(page);
  await page.setViewportSize({ width: 390, height: 400 });
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  const save = dialog.getByRole('button', { name: 'Eintragen' });
  const box = (await dialog.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(400);
  await expect(save).toBeInViewport();
  const body = dialog.locator('[data-slot=dialog-body]');
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await dialog.getByLabel('Genauer Wert').scrollIntoViewIfNeeded();
  await expect(dialog.getByLabel('Genauer Wert')).toBeInViewport();
  await expect(save).toBeInViewport();
});

test('weight entries delete by swipe only, with undo', async ({ page }) => {
  await register(page);
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await dialog.getByLabel('Genauer Wert').fill('84,5');
  await dialog.getByRole('button', { name: 'Eintragen' }).click();
  await expect(dialog).toHaveCount(0);
  const entries = page.locator('section', { has: page.getByRole('heading', { name: 'Einträge' }) });
  // No trash icon in the row any more; the delete button only appears after a swipe.
  const del = entries.getByRole('button', { name: /^Eintrag vom .* löschen$/ });
  await expect(del).toBeHidden();
  await swipeLeft(page, entries.getByText('84,5 kg', { exact: true }));
  await del.click();
  // The toast of the weigh-in may still stand below it, with an undo of its own.
  const deleted = page.locator('[data-sonner-toast]').filter({ hasText: 'Gewicht gelöscht' });
  await expect(deleted).toBeVisible();
  await expect(entries).toHaveCount(0);
  await deleted.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(entries.getByText('84,5 kg', { exact: true })).toBeVisible();

  // Deleted again without undo: the trash under "Mehr" brings it back. (The row sits at the bottom
  // of a short page, where the leaving toast would catch the swipe; one with an undo stands longer.)
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
  await swipeLeft(page, entries.getByText('84,5 kg', { exact: true }));
  await del.click();
  await expect(entries).toHaveCount(0);
  await page.goto('/more');
  await expect(page.getByRole('link', { name: /Papierkorb.*1 Eintrag/ })).toBeVisible();
  await page.getByRole('link', { name: /Papierkorb/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Papierkorb' })).toBeVisible();
  await expect(page.getByText('Keine gelöschten Meals')).toBeVisible();
  await page.getByRole('button', { name: /^Gewicht vom .* wiederherstellen$/ }).click();
  await expect(page.getByText(/^Gewicht vom .* wiederhergestellt$/)).toBeVisible();
  await expect(page.getByText('Keine gelöschten Gewichtseinträge')).toBeVisible();
  await page.goto('/progress');
  await expect(entries.getByText('84,5 kg', { exact: true })).toBeVisible();
});

test('saved meals delete by swipe, with undo', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Müsli', '320');
  await saveDiaryMeal(page, 'Frühstück', 'Müsli-Frühstück');
  await page.goto('/meals');
  // A swipe does not open the meal.
  await swipeLeft(page, 'Müsli-Frühstück');
  await expect(page).toHaveURL(/\/meals$/);
  await page.getByRole('button', { name: 'Müsli-Frühstück löschen' }).click();
  await expect(page.getByText('„Müsli-Frühstück“ gelöscht')).toBeVisible();
  await expect(page.getByRole('link', { name: /Müsli-Frühstück/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('link', { name: /Müsli-Frühstück/ })).toBeVisible();

  // Without undo the meal waits in the trash.
  await swipeLeft(page, 'Müsli-Frühstück');
  await page.getByRole('button', { name: 'Müsli-Frühstück löschen' }).click();
  await expect(page.getByRole('link', { name: /Müsli-Frühstück/ })).toHaveCount(0);
  await page.goto('/settings/trash');
  const trashRow = page.getByRole('listitem').filter({ hasText: 'Müsli-Frühstück' });
  await expect(trashRow.getByText(/^1\sZutat$/)).toBeVisible();
  await expect(trashRow.getByText(/^gelöscht am/)).toBeVisible();
  await page.getByRole('button', { name: 'Müsli-Frühstück wiederherstellen' }).click();
  await expect(page.getByText('„Müsli-Frühstück“ wiederhergestellt')).toBeVisible();
  await page.goto('/meals');
  await expect(page.getByRole('link', { name: /Müsli-Frühstück/ })).toBeVisible();
});

test('steps from Apple Health: access, import by the shortcut, typed kcal stay, trash', async ({ page }) => {
  await register(page);
  // The app's day: before the day start the shortcut's calendar day is not the day the diary shows.
  const today = await appDay(page);
  // Without an access the training card has no footprints to fetch steps.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^Training/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Schritte abrufen' })).toHaveCount(0);

  // Mehr → Schritte: the access is shown once, with the address to send to. The row on /more says "Nicht
  // eingerichtet" only once the server said so.
  await page.goto('/settings/steps');
  await expect(page.getByText('nicht eingerichtet', { exact: true })).toBeVisible();
  await page.goto('/more');
  await expect(page.getByRole('link', { name: /Schritte.*Nicht eingerichtet/ })).toBeVisible();
  await page.getByRole('link', { name: /^Schritte/ }).click();
  await expect(page.getByRole('heading', { name: 'Einrichten' })).toBeVisible();
  await expect(page.getByText('Gruppieren nach Tag').first()).toBeVisible();
  await page.getByRole('button', { name: 'Zugang erstellen' }).click();
  const token = (await page.locator('code', { hasText: /^ftst_/ }).textContent())!;
  await expect(page.getByText('Nur jetzt sichtbar', { exact: true })).toBeVisible();
  await expect(page.locator('code', { hasText: /\/api\/steps\/import$/ })).toBeVisible();

  // The shortcut: day-first lists as text, like an iPhone without a date format sends them.
  const send = (steps: string) =>
    page.request.post('/api/steps/import', {
      headers: { authorization: `Bearer ${token}` },
      data: {
        stepDates: today,
        stepValues: steps,
        distanceDates: today,
        distanceValues: '6,1 km',
        now: today,
      },
    });
  expect((await send('8432')).ok()).toBe(true);

  // The diary pulls it on start: the steps row stands first; on an iPhone (this project's user agent)
  // the footprints in the training card header fetch new steps.
  await page.goto('/');
  const row = page.getByRole('link', { name: '8.432 Schritte' });
  await expect(row).toBeVisible();
  await expect(page.getByText('6,1 km', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Schritte abrufen' })).toHaveCount(1);
  await expect(
    page.locator('section', { has: page.getByRole('heading', { name: /^Training/ }) }).getByRole('button', {
      name: 'Schritte abrufen',
    }),
  ).toBeVisible();
  // No "training" for the week strip and no suggestion of steps.
  await expect(page.getByRole('link', { name: /Training eingetragen$/ })).toHaveCount(0);

  // Typed kcal (from the watch) stay when the next import raises the steps.
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/steps/${today}$`));
  await page.getByLabel('Verbrauch').fill('290');
  // The change must reach the server before the shortcut sends again (else the newer import wins).
  const pushed = page.waitForResponse((r) => r.url().includes('/api/sync/push'));
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page.getByText('+290', { exact: true })).toBeVisible();
  await pushed;
  expect((await send('9000')).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole('link', { name: '9.000 Schritte' })).toBeVisible();
  await expect(page.getByText('+290', { exact: true })).toBeVisible();

  // Deleting asks nothing (undo instead); the next import leaves the day alone; the trash brings it back.
  await page.getByRole('link', { name: '9.000 Schritte' }).click();
  const deleted = page.waitForResponse((r) => r.url().includes('/api/sync/push'));
  await page.getByRole('button', { name: 'Schritte löschen' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Schritte gelöscht', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Schritte$/ })).toHaveCount(0);
  await deleted;
  expect((await send('9500')).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Training/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Schritte$/ })).toHaveCount(0);
  await page.goto('/settings/trash');
  await page.getByRole('button', { name: /^Schritte vom .* wiederherstellen$/ }).click();
  await expect(page.getByText(/^Schritte vom .* wiederhergestellt$/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: '9.000 Schritte' })).toBeVisible();

  // Mehr → Schritte lists the calls: the one after the deletion changed nothing.
  await page.goto('/settings/steps');
  await expect(page.getByRole('heading', { name: 'Letzte Abrufe' })).toBeVisible();
  await expect(page.getByText('1 Tag · 0 geändert · 1 mit Strecke')).toBeVisible();
});

test('weight chart: forecasts open below it, kept per device; entries show the newest seven', async ({
  page,
}) => {
  await register(page);
  await page.goto('/progress');
  // 30 days with two meals and a weigh-in each, the weight falling steadily.
  await page.evaluate(async () => {
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = Date.now();
    const records: unknown[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const date = iso(d);
      const at = d.getTime();
      records.push({
        table: 'weightEntries',
        data: { id: `w:${date}`, updatedAt: now, deleted: false, date, kg: 85 - (29 - i) * 0.07 },
      });
      for (const meal of [0, 1])
        records.push({
          table: 'foodEntries',
          data: {
            id: `e2e-${date}-${meal}`,
            updatedAt: now,
            deleted: false,
            date,
            meal,
            loggedAt: at + meal * 3_600_000,
            foodId: null,
            source: 'quick',
            name: meal ? 'Abendessen' : 'Mittagessen',
            brand: null,
            grams: null,
            portionLabel: null,
            portionGrams: null,
            quantity: 1,
            per100: null,
            nutrients: { ENERCC: 1000 },
            mealId: null,
            aiAnalysisId: null,
          },
        });
    }
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
  });
  await page.reload();
  // The weight chart always; "Prognose" below it opens the second chart.
  await expect(page.getByRole('img', { name: /^Gewicht der letzten 30 Tage/ })).toBeVisible();
  const forecastTable = page.locator('figure.ft-chart table.sr-only', {
    has: page.locator('th', { hasText: /^Prognose$/ }),
  });
  await expect(forecastTable).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Prognose', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(forecastTable).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^Gewicht der letzten 30 Tage/ })).toBeVisible();
  // Today has a forecast 14 days ahead: the last row of the table carries it in the last column.
  await expect(forecastTable.locator('tbody tr').last().locator('td').last()).toHaveText(
    /^\d+(,\d)? kg für \d/,
  );
  // The chart itself chooses the day: one step back, its forecast still reaches the right edge.
  const legend = page.getByTestId('forecast-legend');
  await expect(legend).toContainText('Heute,');
  // The need has one number in the app, in the card above: here only the name of its line.
  await expect(
    page.getByTestId('forecast-kcal-legend').getByRole('listitem').filter({ hasText: 'Bedarf' }),
  ).toHaveText('Bedarf am Tag');
  // In sight the forecast in figures; how good it is and the one without calories only after a tap.
  await expect(legend.getByRole('listitem')).toHaveText([/^Prognose \d+\. .*kg$/, /^Spanne.* bis .*kg$/]);
  const plain = page.locator('figure.ft-chart path[stroke="var(--muted-foreground)"]');
  await expect(plain).toHaveCount(0);
  const accuracy = legend.getByRole('button', { name: 'Genauigkeit', exact: true });
  await expect(accuracy).toHaveAttribute('aria-expanded', 'false');
  await accuracy.click();
  await expect(page.getByTestId('forecast-accuracy')).toContainText(
    /Trend lag in der Spanne\s*\d+ von 10 Fällen/,
  );
  await expect(plain).toHaveCount(1);
  await accuracy.click();
  await expect(plain).toHaveCount(0);
  const end = (await legend.getByText(/^Prognose \d+\. /).textContent())!;
  const chooser = page.getByRole('slider', { name: 'Tag der Prognose' });
  await chooser.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(legend).not.toContainText('Heute,');
  await expect(legend.getByText(end, { exact: true })).toBeVisible();
  await expect(page.getByTestId('forecast-kcal')).toBeVisible();

  // Open stays open on this device; closing hides the second chart.
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(forecastTable).toHaveCount(1);
  await toggle.click();
  await expect(forecastTable).toHaveCount(0);

  // The entries list shows the newest seven; the others open below.
  const entries = page.locator('section', { has: page.getByRole('heading', { name: 'Einträge' }) });
  const rows = entries.getByRole('button', { name: /kg/ });
  await expect(rows).toHaveCount(7);
  const older = entries.getByRole('button', { name: 'Ältere Einträge (23)' });
  await older.click();
  await expect(rows).toHaveCount(30);
});

test('logged from a saved meal or training, one part is still a group: a tap opens its group page', async ({
  page,
}) => {
  // The twin rule of meal groups and training packages, by finger.
  await register(page);
  // A saved meal of one ingredient, logged into Mittagessen.
  await quickAdd(page, 0, 'Joghurt', '150');
  await saveDiaryMeal(page, 'Frühstück', 'Joghurtschale');
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Joghurtschale/ }).tap();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const lunch = mealCard(page, 'Mittagessen');
  await expect(lunch.getByRole('button', { name: '1 Zutat von Joghurtschale' })).toBeVisible();
  await lunch.getByRole('link', { name: 'Joghurtschale', exact: true }).tap();
  await expect(page).toHaveURL(/\/diary-group\/[^/?]+\?date=/);
  await expect(pageTitle(page, 'Joghurtschale')).toBeVisible();

  // A saved training of one activity, logged.
  await page.goto('/exercise');
  await searchTraining(page, 'dehn');
  await page.getByRole('link', { name: /^Dehnen/ }).tap();
  await pickFromPage(page, 'Als Training speichern', { how: 'tap' });
  const dialog = page.getByRole('dialog', { name: 'Training speichern' });
  await dialog.getByLabel('Name').fill('Abenddehnen');
  await dialog.getByRole('button', { name: 'Training speichern' }).tap();
  // Saved before the page is left (a navigation right after the tap can drop the write).
  await expect(page.getByText('Gespeichert als „Abenddehnen“')).toBeVisible();
  await page.goto('/exercise?tab=mine');
  // The row's name starts with its picture's "Training".
  await page.getByRole('link', { name: /Abenddehnen/ }).tap();
  await expect(page).toHaveURL(/\/trainings\//);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByRole('button', { name: '1 Aktivität · 30 Min. von Abenddehnen' })).toBeVisible();
  await page.getByRole('link', { name: 'Abenddehnen', exact: true }).tap();
  await expect(page).toHaveURL(/\/diary-training\/[^/?]+\?date=/);
  await expect(pageTitle(page, 'Abenddehnen')).toBeVisible();
});
