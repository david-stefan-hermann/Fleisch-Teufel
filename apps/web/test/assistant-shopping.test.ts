import { uuidv7, type AssistantOp, type AssistantTurnResult } from '@ft/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import {
  addShoppingEntries,
  createShoppingGroup,
  deleteDoneShoppingEntries,
  deleteShoppingEntries,
  deleteShoppingLists,
  hideDoneShoppingEntries,
  readShoppingList,
  readShoppingLists,
  renameShoppingList,
  setShoppingDone,
  startNewShoppingList,
} from '@/db/shopping';
import { runUndo } from '@/db/undo';
import { applyOps, lastTarget, summaryText, type ApplyEnv } from '@/features/assistant/execute';
import { contextFor, enqueueTurn, processAssistantQueue, undoTurn } from '@/features/assistant/queue';
import { historyOf } from '@/features/shopping/actions';

const db = () => new UserDb(`t-${uuidv7()}`);
const TODAY = '2026-12-24';
const env: ApplyEnv = {
  now: new Date(2026, 11, 24, 18, 0).getTime(),
  today: TODAY,
  mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
};

const add = (over: Partial<Extract<AssistantOp, { kind: 'addShopping' }>> = {}): AssistantOp => ({
  kind: 'addShopping',
  listId: null,
  listName: null,
  groupId: null,
  entries: ['Milch', 'Eier'],
  ...over,
});
const newList = async (d: UserDb, name: string) => {
  const id = await startNewShoppingList(d);
  await renameShoppingList(d, id, name);
  return id;
};
/** The entries of a list as shown, those of a group with its name, ticked ones with "x". */
const shown = async (d: UserDb, listId: string) => {
  const { view } = (await readShoppingList(d, listId))!;
  const text = (e: (typeof view.ungrouped)[number]) => `${e.doneAt ? 'x ' : ''}${e.item.text}`;
  return [
    ...view.ungrouped.map(text),
    ...view.groups.flatMap((g) => g.entries.map((e) => `${g.group.name}/${text(e)}`)),
  ];
};
const tick = () => new Promise((r) => setTimeout(r, 3));

describe('applyOps on shopping lists', () => {
  it('adds entries to the named list, writes nothing into the diary, and undoes them', async () => {
    const d = db();
    const id = await newList(d, 'Einkauf');
    const r = await applyOps(d, [add({ listId: id })], env);
    expect(await shown(d, id)).toEqual(['Milch', 'Eier']);
    expect(await d.foodEntries.count()).toBe(0);
    expect(summaryText(r.applied)).toBe('Liste „Einkauf“: Milch, Eier');
    expect(lastTarget(r.applied)).toBeNull();
    await runUndo(d, r.undo);
    expect(await shown(d, id)).toEqual([]);
  });

  it('adds into a group of the list; a group of another list or a deleted one does not count', async () => {
    const d = db();
    const id = await newList(d, 'Einkauf');
    const group = (await createShoppingGroup(d, id, 'Gemüse', [])).id!;
    const r = await applyOps(d, [add({ listId: id, groupId: group, entries: ['Tomaten'] })], env);
    expect(r.applied[0]!.text).toBe('Liste „Einkauf“, Gemüse: Tomaten');
    const other = await newList(d, 'Baumarkt');
    await applyOps(d, [add({ listId: other, groupId: group, entries: ['Nägel'] })], env);
    expect(await shown(d, id)).toEqual(['Gemüse/Tomaten']);
    expect(await shown(d, other)).toEqual(['Nägel']);
  });

  it('without a list: the one used last; when it is gone too, one new list for the whole turn', async () => {
    const d = db();
    const a = await newList(d, 'A');
    await tick();
    const b = await newList(d, 'B');
    await tick();
    await addShoppingEntries(d, a, 'Brot');
    await applyOps(d, [add()], env);
    expect(await shown(d, a)).toEqual(['Brot', 'Milch', 'Eier']);
    // Deleted meanwhile: nothing said is lost.
    await deleteShoppingLists(d, [a]);
    await applyOps(d, [add({ listId: a })], env);
    expect(await shown(d, b)).toEqual(['Milch', 'Eier']);
    await deleteShoppingLists(d, [b]);
    const r = await applyOps(d, [add(), add({ entries: ['Salz'] })], env);
    const lists = await readShoppingLists(d);
    expect(lists).toHaveLength(1);
    expect(await shown(d, lists[0]!.id)).toEqual(['Milch', 'Eier', 'Salz']);
    expect(r.applied[0]!.text).toBe('Liste „Neue Liste“: Milch, Eier');
  });

  it('makes a list with the wanted name once, and gives a new list on screen its record', async () => {
    const d = db();
    await applyOps(
      d,
      [add({ listName: 'Baumarkt' }), add({ listName: 'baumarkt', entries: ['Nägel'] })],
      env,
    );
    expect((await readShoppingLists(d)).map((l) => l.name)).toEqual(['Baumarkt']);
    const fresh = await startNewShoppingList(d);
    await applyOps(d, [add({ listId: fresh })], env);
    expect(await shown(d, fresh)).toEqual(['Milch', 'Eier']);
  });

  it('puts each entry back into its group, says one only when all are in it, and opens a ticked one again', async () => {
    const d = db();
    const id = await newList(d, 'Einkauf');
    const { ids } = await addShoppingEntries(d, id, 'Milch\nQuark\nBrot');
    await createShoppingGroup(d, id, 'Kühlregal', ids.slice(0, 2));
    await deleteShoppingEntries(d, ids.slice(0, 2));
    const mixed = await applyOps(d, [add({ listId: id, entries: ['Milch', 'Eier'] })], env);
    expect(mixed.applied[0]!.text).toBe('Liste „Einkauf“: Milch, Eier');
    expect(await shown(d, id)).toEqual(['Brot', 'Eier', 'Kühlregal/Milch']);
    const same = await applyOps(d, [add({ listId: id, entries: ['quark'] })], env);
    expect(same.applied[0]!.text).toBe('Liste „Einkauf“, Kühlregal: quark');

    await setShoppingDone(d, [ids[2]!], true);
    await hideDoneShoppingEntries(d, id);
    const again = await applyOps(d, [add({ listId: id, entries: ['Brot'] })], env);
    expect(await shown(d, id)).toEqual(['Brot', 'Eier', 'Kühlregal/Milch', 'Kühlregal/quark']);
    await runUndo(d, again.undo);
    expect((await readShoppingList(d, id))!.view.hidden.map((e) => e.item.text)).toEqual(['Brot']);
  });

  it('a ticked entry of another group than the one named stays as it is', async () => {
    const d = db();
    const id = await newList(d, 'Einkauf');
    const { ids } = await addShoppingEntries(d, id, 'Gurke');
    const group = (await createShoppingGroup(d, id, 'Gemüse', [])).id!;
    await setShoppingDone(d, ids, true);
    await applyOps(d, [add({ listId: id, groupId: group, entries: ['Gurke'] })], env);
    expect(await shown(d, id)).toEqual(['x Gurke', 'Gemüse/Gurke']);
  });

  it('the list used last is still that one after what was bought is deleted', async () => {
    const d = db();
    const a = await newList(d, 'A');
    const { ids } = await addShoppingEntries(d, a, 'Brot');
    await tick();
    const b = await newList(d, 'B');
    await tick();
    await setShoppingDone(d, ids, true);
    await deleteDoneShoppingEntries(d, a);
    await applyOps(d, [add()], env);
    expect(await shown(d, a)).toEqual(['Milch', 'Eier']);
    expect(await shown(d, b)).toEqual([]);
  });

  it('ticks open entries only; unknown ones are left out', async () => {
    const d = db();
    const id = await newList(d, 'Einkauf');
    const { ids } = await addShoppingEntries(d, id, 'Milch\nEier');
    await setShoppingDone(d, [ids[1]!], true);
    const r = await applyOps(d, [{ kind: 'tickShopping', itemIds: [...ids, 'gone'] }], env);
    expect(summaryText(r.applied)).toBe('Abgehakt: Milch');
    expect(await shown(d, id)).toEqual(['x Milch', 'x Eier']);
    await runUndo(d, r.undo);
    expect(await shown(d, id)).toEqual(['Milch', 'x Eier']);
    const none = await applyOps(d, [{ kind: 'tickShopping', itemIds: ['gone'] }], env);
    expect(none).toMatchObject({ applied: [], skipped: 1 });
  });
});

describe('a turn about shopping lists', () => {
  afterEach(() => vi.unstubAllGlobals());

  const turnOf = (shownListId?: string) => ({
    requestId: 'r',
    createdAt: Date.now(),
    source: 'text' as const,
    shownDate: TODAY,
    status: 'waiting' as const,
    ...(shownListId && { shownListId }),
  });

  it('sends the lists, the one on screen first, else the one used last; ticked entries stay here', async () => {
    const d = db();
    const a = await newList(d, 'A');
    await tick();
    const b = await newList(d, 'B');
    const group = (await createShoppingGroup(d, a, 'Gemüse', [])).id!;
    await addShoppingEntries(d, a, 'Tomaten', group);
    const { ids } = await addShoppingEntries(d, a, 'Milch\nEier');
    await tick();
    await setShoppingDone(d, [ids[1]!], true);
    const { shopping } = await contextFor(d, turnOf());
    expect(shopping!.currentId).toBe(a);
    expect(shopping!.lists.map((l) => [l.name, l.open])).toEqual([
      ['A', 2],
      ['B', 0],
    ]);
    expect(shopping!.lists[0]!.entries.map((e) => [e.text, e.groupId])).toEqual([
      ['Milch', null],
      ['Tomaten', group],
    ]);
    expect((await contextFor(d, turnOf(b))).shopping!.currentId).toBe(b);
    const fresh = await startNewShoppingList(d);
    expect((await contextFor(d, turnOf(fresh))).shopping!.currentId).toBe(fresh);
    expect((await contextFor(db(), turnOf())).shopping).toEqual({ currentId: null, lists: [] });
  });

  it('sends at most 300 entries, with the real count', async () => {
    const d = db();
    const a = await newList(d, 'A');
    await addShoppingEntries(d, a, Array.from({ length: 310 }, (_, i) => `E${i}`).join('\n'));
    const [list] = (await contextFor(d, turnOf())).shopping!.lists;
    expect([list!.open, list!.entries.length]).toEqual([310, 300]);
  });

  const run = async (d: UserDb, ops: AssistantOp[]) => {
    const answer: AssistantTurnResult = {
      turnId: 'x',
      transcript: 'x',
      ops,
      question: null,
      reply: null,
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
    };
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify(answer), { headers: { 'content-type': 'application/json' } }),
      ),
    );
    const id = await enqueueTurn(d, { source: 'text', shownDate: TODAY, text: 'x' });
    await processAssistantQueue(d);
    return id;
  };

  it('can be taken back as a turn and on the page of the list, never twice', async () => {
    const d = db();
    const list = await newList(d, 'Einkauf');
    const first = await run(d, [add({ listId: list })]);
    expect(historyOf(d).last(list)!.label).toBe('2 Einträge hinzugefügt');
    expect(await undoTurn(d, first)).toBe(true);
    expect(await shown(d, list)).toEqual([]);
    expect(historyOf(d).last(list)).toBeNull();

    const second = await run(d, [add({ listId: list, entries: ['Milch'] })]);
    await historyOf(d).run(list, historyOf(d).last(list)!);
    expect(await shown(d, list)).toEqual([]);
    expect((await d.assistantTurns.get(second))!.undoneAt).toBeTypeOf('number');
    expect(historyOf(d).last(list)).toBeNull();
  });

  it('"Wiederholen" on the list does it once more: the turn counts again and can be taken back as before', async () => {
    const d = db();
    const list = await newList(d, 'Einkauf');
    const history = historyOf(d);
    const id = await run(d, [add({ listId: list, entries: ['Milch'] })]);
    const undone = async () => (await d.assistantTurns.get(id))!.undoneAt;
    for (const back of [
      () => history.run(list, history.last(list)!),
      () => undoTurn(d, id),
      () => history.run(list, history.last(list)!),
    ]) {
      await back();
      expect(await shown(d, list)).toEqual([]);
      expect(await undone()).toBeTypeOf('number');
      expect(history.last(list)).toBeNull();
      await history.redo(list, history.lastUndone(list)!);
      expect(await shown(d, list)).toHaveLength(1);
      expect(await undone()).toBeUndefined();
      expect(history.lastUndone(list)).toBeNull();
    }
  });

  it('on the page of the list only what is on it goes back, the diary keeps its part', async () => {
    const d = db();
    const list = await newList(d, 'Einkauf');
    const quick: AssistantOp = {
      kind: 'logQuick',
      date: TODAY,
      meal: 1,
      diaryMealId: null,
      mealName: null,
      kcal: 100,
      proteinG: null,
      carbsG: null,
      fatG: null,
      text: 'Kuchen',
    };
    const id = await run(d, [quick, add({ listId: list })]);
    await historyOf(d).run(list, historyOf(d).last(list)!);
    expect(await shown(d, list)).toEqual([]);
    expect((await d.foodEntries.toArray()).map((e) => e.deleted)).toEqual([false]);
    expect((await d.assistantTurns.get(id))!.undoneAt).toBeUndefined();
  });
});
