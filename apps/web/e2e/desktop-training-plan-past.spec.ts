import { CYCLE_REST, freeSessionId, sessionEntryId, trainingRowId } from '@ft/shared';
import { expect, test, type Page } from '@playwright/test';
import { appDay } from './days';
import { deskAccount, toast } from './deskAccount';

/** Earlier trainings on the page of the plan: going on with them, changing them, the trash. The plan is invented. */

const PLAN = 'e2e-past-plan';
const UNIT = 'unitpastaa';
const [ROW, PULL, GONE] = ['exrowwwwww', 'expullllll', 'exgonewwww'];

const base = (id: string, age = 60_000) => ({ id, updatedAt: Date.now() - age, deleted: false });
const cell = (l: string, r: string) => ({ l, r, done: true, at: null, open: null, auto: false });
const row = (session: string, id: string, name: string, position: number, sets: object) => ({
  table: 'trainingRows',
  data: {
    ...base(trainingRowId(session, id)),
    ...{ sessionId: session, exerciseId: id, name, position, extra: false, target: null },
    ...{ added: null, skipped: false, by: null, sets, seen: null, marks: null },
  },
});
const exercise = (id: string, name: string, over: object = {}) => ({
  ...{ id, name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
  ...over,
});

const push = async (page: Page, records: object[]) => {
  const res = await page.request.post('/api/sync/push', { data: { records } });
  expect(res.ok()).toBe(true);
  expect(((await res.json()) as { rejected: unknown[] }).rejected).toEqual([]);
};

/** One training taken over from elsewhere two weeks ago (no clock, no diary entry), with an exercise the plan lost. */
async function seed(page: Page) {
  const day = await appDay(page, -14);
  const session = freeSessionId(UNIT, day, []);
  await push(page, [
    {
      table: 'trainingPlans',
      data: {
        ...base(PLAN),
        name: 'Beispielplan',
        units: [
          {
            id: UNIT,
            code: 'A1',
            name: 'Rücken',
            exercises: [exercise(ROW, 'Rudern'), exercise(PULL, 'Klimmzug', { load: 'band' })],
          },
        ],
        cycle: [UNIT, CYCLE_REST],
        purgedAt: null,
      },
    },
    {
      table: 'trainingSessions',
      data: {
        ...base(session),
        ...{ planId: PLAN, unitId: UNIT, unitName: 'A1 Rücken', date: day, state: 'done' },
        ...{ log: null, baseMs: null, minutes: 45, logged: false, seen: null, marks: null, purgedAt: null },
      },
    },
    row(session, ROW, 'Rudern', 0, { '1': cell('40', '10'), '2': cell('42', '9') }),
    row(session, PULL, 'Klimmzug', 1, { '1': cell('lila', '6'), '2': cell('lila', '5') }),
    row(session, GONE, 'Beinpresse', 2, { '1': cell('90', '10') }),
  ]);
  return { day, session };
}

const sheet = (page: Page) => page.locator('[data-sheet]');
const field = (page: Page, name: string) => sheet(page).getByLabel(name, { exact: true });
const short = (day: string) => `${day.slice(8)}.${day.slice(5, 7)}.`;
const heads = (page: Page) => sheet(page).locator('th[data-day]');
const menuOf = (page: Page, day: string) =>
  sheet(page).getByRole('button', { name: `Aktionen für ${short(day)}` });
const duration = (page: Page, day: string) =>
  sheet(page).getByRole('button', { name: `Dauer am ${short(day)}` });

async function open(page: Page) {
  await deskAccount(page, null);
  const seeded = await seed(page);
  await page.goto('/training-plan');
  await expect(field(page, 'Rudern, Satz 1, Last')).toHaveValue('40', { timeout: 30_000 });
  return seeded;
}

/** The living diary entries on the server. */
const entries = async (page: Page) => {
  const res = await page.request.get('/api/sync/pull?since=0');
  const { changes } = (await res.json()) as {
    changes: { table: string; data: { id: string; deleted: boolean; date: string; minutes: number } }[];
  };
  return changes.flatMap((c) => (c.table === 'exerciseEntries' && !c.data.deleted ? [c.data] : []));
};
const logged = async (page: Page) => (await entries(page)).map((e) => [e.date, e.minutes]);

const typeInto = async (page: Page, target: ReturnType<typeof field>, value: string) => {
  await target.click();
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
  await expect(target).toHaveValue(value);
  // Left again: the next click reaches the cell anew and the first digit replaces.
  await target.blur();
};

/** A tap on the minutes at the foot opens their window. */
const setDuration = async (page: Page, day: string, minutes: string) => {
  await duration(page, day).click();
  const dialog = page.getByRole('dialog');
  await typeInto(page, dialog.getByLabel(`Dauer am ${short(day)} in Minuten`), minutes);
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await expect(duration(page, day)).toHaveText(`${minutes} min`);
};

test('goes on with a training taken over and finishes it at its date', async ({ page }) => {
  const { day, session } = await open(page);
  const middle = async (l: ReturnType<typeof field>) => {
    const box = (await l.boundingBox())!;
    return box.x + box.width / 2;
  };
  const foot = duration(page, day);
  expect(Math.abs((await middle(foot)) - (await middle(foot.locator('xpath=ancestor::td'))))).toBeLessThan(1);
  await menuOf(page, day).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Weiter trainieren', 'Löschen']);
  await page.getByRole('menuitem', { name: 'Weiter trainieren' }).click();
  const today = sheet(page).locator('th[data-today-head]');
  await expect(today).toContainText(short(day));
  await expect(heads(page)).toHaveCount(0);
  await typeInto(page, field(page, 'Rudern, Satz 2, Wiederholungen'), '11');
  await page.getByRole('button', { name: 'Beenden' }).click();
  await expect(heads(page)).toHaveCount(1);
  await expect(field(page, `Rudern, Satz 2, ${short(day)}, Wiederholungen`)).toHaveValue('11');
  await expect(duration(page, day)).toHaveText('45 min');
  await expect.poll(() => logged(page)).toEqual([[day, 45]]);
  expect((await entries(page))[0]!.id).toBe(sessionEntryId(session));
  await page.reload();
  await expect(field(page, `Rudern, Satz 2, ${short(day)}, Wiederholungen`)).toHaveValue('11');
});

test('changes an earlier training in place; corner, undo, trash and the exercises of before', async ({
  page,
}) => {
  const { day } = await open(page);
  const reps = field(page, `Rudern, Satz 1, ${short(day)}, Wiederholungen`);
  await typeInto(page, reps, '12');
  await expect(sheet(page).locator('[data-changed]')).toHaveCount(1);
  await expect(reps.locator('..')).toHaveAttribute('title', 'vorher 10');
  await toast(page, `„Rudern“, Satz 1 am ${short(day)} geändert`)
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(reps).toHaveValue('10');
  await expect(sheet(page).locator('[data-changed]')).toHaveCount(0);
  await typeInto(page, reps, '13');

  const fold = sheet(page).getByRole('button', { name: 'Frühere Übungen 1' });
  const old = field(page, `Beinpresse, Satz 1, ${short(day)}, Last`);
  await expect(old).toHaveCount(0);
  await fold.click();
  await expect(old).toHaveValue('90');
  await typeInto(page, old, '95');

  await page.goto('/settings/trash');
  const trash = page.locator('section', { has: page.getByRole('heading', { name: 'Trainingsplan' }) });
  await expect(trash.getByText('90 × 10 → 95 × 10')).toBeVisible();
  await trash.getByRole('button', { name: /Rudern, Satz 1 Rückgängig/ }).click();
  await expect(trash.getByText('40 × 10 → 40 × 13')).toHaveCount(0);
  await page.goto('/training-plan');
  await expect(reps).toHaveValue('10');
});

test('date, duration and deleting carry the diary entry along', async ({ page }) => {
  await open(page);
  const today = await appDay(page, 0);
  const before = await appDay(page, -1);
  await field(page, 'Rudern, Satz 1, Wiederholungen').click();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Beenden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Offen lassen' }).click();
  await expect(heads(page)).toHaveCount(2);
  // Under a minute: no entry until a duration is typed.
  await expect.poll(() => logged(page)).toEqual([]);
  await setDuration(page, today, '30');
  await expect.poll(() => logged(page)).toEqual([[today, 30]]);

  await sheet(page)
    .getByRole('button', { name: `Datum ${short(today)} ändern` })
    .click();
  const calendar = page.getByRole('dialog', { name: 'Datum wählen' });
  if (before.slice(0, 7) !== today.slice(0, 7))
    await calendar.getByRole('button', { name: 'Vorheriger Zeitraum' }).click();
  await calendar.locator(`[data-date="${before}"]`).click();
  await expect(duration(page, before)).toHaveText('30 min');
  await expect.poll(() => logged(page)).toEqual([[before, 30]]);
  await setDuration(page, before, '0');
  await expect.poll(() => logged(page)).toEqual([]);
  await setDuration(page, before, '25');
  await expect.poll(() => logged(page)).toEqual([[before, 25]]);

  // A right click on the head opens the same menu as the ⋯.
  await heads(page)
    .first()
    .click({ button: 'right', position: { x: 8, y: 40 } });
  await page.getByRole('menuitem', { name: 'Löschen' }).click();
  await expect(heads(page)).toHaveCount(1);
  await expect.poll(() => logged(page)).toEqual([]);
  await page.goto('/settings/trash');
  await page.getByRole('button', { name: /A1 Rücken.* wiederherstellen/ }).click();
  await expect.poll(() => logged(page)).toEqual([[before, 25]]);
});

test('asks before an open training with a tick gives way', async ({ page }) => {
  const { day } = await open(page);
  await field(page, 'Rudern, Satz 1, Wiederholungen').click();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Pausieren' })).toBeVisible();
  await menuOf(page, day).click();
  await page.getByRole('menuitem', { name: 'Weiter trainieren' }).click();
  const dialog = page.getByRole('dialog', { name: 'A1 läuft schon' });
  await dialog.getByRole('button', { name: 'Offenes Training beenden' }).click();
  await expect(sheet(page).locator('th[data-today-head]')).toContainText(short(day));
  await expect(heads(page)).toHaveCount(1);
});

test('what the phone does to the diary entry: the duration shows here, deleted the values stay', async ({
  page,
}) => {
  await open(page);
  const today = await appDay(page, 0);
  await field(page, 'Rudern, Satz 1, Wiederholungen').click();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Beenden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Offen lassen' }).click();
  await setDuration(page, today, '51');
  await expect.poll(() => logged(page)).toEqual([[today, 51]]);
  const [entry] = await entries(page);

  await push(page, [{ table: 'exerciseEntries', data: { ...entry, minutes: 50, updatedAt: Date.now() } }]);
  await page.reload();
  await expect(duration(page, today)).toHaveText('50 min', { timeout: 30_000 });
  await push(page, [{ table: 'exerciseEntries', data: { ...entry, deleted: true, updatedAt: Date.now() } }]);
  await page.reload();
  await expect(field(page, `Rudern, Satz 1, ${short(today)}, Last`)).toHaveValue('40', { timeout: 30_000 });
  await expect(heads(page)).toHaveCount(2);
});

test('takes back what was replaced or left out on an earlier day, and edits the replacement', async ({
  page,
}) => {
  const { day, session } = await open(page);
  const by = { name: 'Latzug', clip: null, from: 8, to: 12, seconds: false, sets: { '1': cell('55', '9') } };
  const rudern = row(session, ROW, 'Rudern', 0, {});
  const pull = row(session, PULL, 'Klimmzug', 1, { '1': cell('lila', '6') });
  await push(page, [
    { ...rudern, data: { ...rudern.data, by, updatedAt: Date.now() } },
    { ...pull, data: { ...pull.data, skipped: true, updatedAt: Date.now() } },
  ]);
  await page.reload();
  const said = (name: string) => `„${name}“ am ${short(day)}`;
  await sheet(page)
    .getByRole('button', { name: `${said('Rudern')}: ersetzt` })
    .click();
  await page.getByRole('menuitem', { name: 'Werte ändern' }).click();
  const window = page.getByRole('dialog', { name: 'Latzug' });
  await typeInto(page, window.getByLabel('Latzug, Satz 1, Wiederholungen'), '11');
  await window.getByRole('button', { name: 'Fertig' }).click();
  await sheet(page)
    .getByRole('button', { name: `${said('Rudern')}: ersetzt` })
    .click();
  await page.getByRole('menuitem', { name: 'Ersatz zurücknehmen' }).click();
  await expect(sheet(page).getByRole('button', { name: `${said('Rudern')}: ersetzt` })).toHaveCount(0);
  await sheet(page)
    .getByRole('button', { name: `${said('Klimmzug')}: weggelassen` })
    .click();
  await page.getByRole('menuitem', { name: 'Weglassen zurücknehmen' }).click();
  await expect(field(page, `Klimmzug, Satz 1, ${short(day)}, Wiederholungen`)).toHaveValue('6');
});

test('an exercise of one day stands under "Weitere"; arrows go a day on', async ({ page }) => {
  const { session, day } = await open(page);
  const dates = await Promise.all([...Array(14)].map((_, i) => appDay(page, -20 - i)));
  const extra = row(session, 'exonceeeee', 'Ausfallschritte', 3, { '1': cell('20', '10') });
  await push(page, [
    { ...extra, data: { ...extra.data, extra: true } },
    ...dates.flatMap((date) => {
      const id = freeSessionId(UNIT, date, []);
      return [
        {
          table: 'trainingSessions',
          data: {
            ...base(id),
            ...{ planId: PLAN, unitId: UNIT, unitName: 'A1 Rücken', date, state: 'done' },
            ...{
              log: null,
              baseMs: null,
              minutes: 45,
              logged: false,
              seen: null,
              marks: null,
              purgedAt: null,
            },
          },
        },
        row(id, ROW, 'Rudern', 0, { '1': cell('violett', '10') }),
      ];
    }),
  ]);
  await page.reload();
  const line = sheet(page).locator('tr[data-block="Weitere"]');
  const once = line.getByRole('button', { name: `„Ausfallschritte“ am ${short(day)}` });
  await expect(once).toHaveText('Ausfallschritte', { timeout: 30_000 });
  await expect(line).toContainText('3');
  // Right above the line that adds one, and not among the exercises the plan lost.
  await expect(line.locator('xpath=following-sibling::tr[1]')).toContainText('Übung nur heute hinzufügen');
  await expect(sheet(page).getByRole('button', { name: 'Frühere Übungen 1' })).toBeVisible();
  await once.click();
  const dialog = page.getByRole('dialog', { name: 'Ausfallschritte' });
  await expect(dialog.getByLabel('Ausfallschritte, Satz 1, Last')).toHaveValue('20');
  await dialog.getByRole('button', { name: 'Fertig' }).click();

  // Load and repetitions are equally wide.
  const widths = await sheet(page)
    .locator('col')
    .evaluateAll((els) => els.slice(4, -1).map((el) => el.getBoundingClientRect().width));
  widths.splice(2, 1);
  for (let i = 0; i < widths.length; i += 2) expect(widths[i]).toBe(widths[i + 1]);

  const older = page.getByRole('button', { name: 'Ein Tag älter' });
  const newer = page.getByRole('button', { name: 'Ein Tag neuer' });
  const rolled = () => sheet(page).evaluate((el) => el.scrollLeft);
  await expect(newer).toHaveCount(0);
  await older.click();
  await expect.poll(rolled).toBe(widths[2]! * 2);
  await older.click();
  await expect.poll(rolled).toBe((widths[2]! + widths[4]!) * 2);
  await newer.click();
  await newer.click();
  await expect.poll(rolled).toBe(0);
  await expect(newer).toHaveCount(0);
});

test('the dot of a band is as far from its edge as what stands at the right', async ({ page }) => {
  const { day } = await open(page);
  const gaps = await sheet(page).evaluate((box) => {
    const at = (el: Element) => el.getBoundingClientRect();
    const frame = at(box.parentElement!.querySelector('[data-today-frame]')!);
    const dots = [...box.querySelectorAll('tr[data-block="Klimmzug"][data-line="1"] [data-band]')];
    const past = dots.find((d) => d.closest('td[data-day]'))!;
    const today = dots.find((d) => d.closest('td[data-today]'))!;
    const tick = today.closest('tr')!.querySelector('[role="checkbox"]')!;
    const cell = past.closest('td')!;
    return {
      today: [at(today).left - frame.left, frame.right - at(tick).right],
      past: [
        at(past).left - at(cell).left - cell.clientLeft,
        parseFloat(getComputedStyle(cell.querySelector('input')!).paddingRight),
      ],
    };
  });
  expect(gaps.today[0], short(day)).toBeCloseTo(gaps.today[1]!, 0);
  expect(gaps.past[0]).toBeCloseTo(gaps.past[1]!, 0);
});
