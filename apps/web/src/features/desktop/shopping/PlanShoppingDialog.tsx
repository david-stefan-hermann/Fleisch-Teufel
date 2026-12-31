import {
  groupPlanLines,
  shoppingListName,
  uuidv7,
  UNNAMED_SHOPPING_LIST,
  type ISODate,
  type ShoppingList,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { CheckboxRow } from '@/components/ChoiceRows';
import { NewName } from '@/components/desktop/NewName';
import { Field } from '@/components/Field';
import { EmptyState, Section, SectionBody } from '@/components/Page';
import { TextLink } from '@/components/tappable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isPlanDish, isPlanOpen, type PlanShoppingRow } from '@/db/plan';
import {
  addPlannedShopping,
  readShoppingLists,
  renameShoppingList,
  startNewShoppingList,
} from '@/db/shopping';
import { useToday } from '@/hooks/data';
import { usePlan, usePlanShopping } from '@/hooks/plan';
import { useSubmitting } from '@/hooks/useSubmitting';
import { MessageError } from '@/lib/api';
import { fmt0, fmtWeekdayDot, fmtWeekdayShort } from '@/lib/format';
import { notifyChanged } from '@/lib/notifyChanged';
import { cn } from '@/lib/utils';

/**
 * "Auf die Einkaufsliste": the open dishes of `days` as ingredients, added up and by department. What the chosen list holds
 * already is named and left unchosen.
 */
export function PlanShoppingDialog({
  days,
  open,
  onOpenChange,
}: {
  days: readonly ISODate[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Auf die Einkaufsliste</DialogTitle>
        </DialogHeader>
        <Lists days={days} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Lists({ days, onClose }: { days: readonly ISODate[]; onClose: () => void }) {
  const db = useDb();
  const lists = useLiveQuery(() => readShoppingLists(db), [db]);
  if (!lists) return null;
  return <Form days={days} lists={lists} onClose={onClose} />;
}

/** The list the person has named here; its record comes with the ingredients. */
interface Pending {
  id: string;
  name: string;
}

function Form({
  days,
  lists,
  onClose,
}: {
  days: readonly ISODate[];
  lists: readonly ShoppingList[];
  onClose: () => void;
}) {
  const db = useDb();
  const today = useToday();
  const { busy, run } = useSubmitting();
  const sorted = [...days].sort();
  const plan = usePlan(sorted[0] ?? today, sorted.at(-1) ?? today);
  const open = (plan ?? []).filter((p) => isPlanDish(p) && isPlanOpen(p, today));
  const countOn = (day: ISODate) => open.filter((p) => p.entry.date === day).length;
  const offered = sorted.filter((d) => countOn(d) > 0);
  const [off, setOff] = useState<ReadonlySet<ISODate>>(new Set());
  const chosenDays = offered.filter((d) => !off.has(d));
  // Without a list yet, the ingredients begin one.
  const [pending, setPending] = useState<Pending | null>(() =>
    lists.length === 0 ? { id: uuidv7(), name: '' } : null,
  );
  // Held from the opening on: a list deleted meanwhile is said, not swapped for another one.
  const [listId, setPicked] = useState(() => lists[0]?.id ?? pending!.id);
  const list = lists.find((l) => l.id === listId);
  const listName = list ? shoppingListName(list) : pending?.name || UNNAMED_SHOPPING_LIST;
  /** Rows turned by hand; the others are chosen unless the list has them. */
  const [turned, setTurned] = useState<ReadonlyMap<string, boolean>>(new Map());
  const rows = usePlanShopping(listId, chosenDays, today);
  const isOn = (row: PlanShoppingRow) => turned.get(row.key) ?? !row.listed;
  const chosen = (rows ?? []).filter(isOn);

  const turn = (keys: readonly string[], on: boolean) =>
    setTurned(new Map([...turned, ...keys.map((k) => [k, on] as const)]));

  const add = () =>
    run(async () => {
      let target = listId;
      // Only the one named here has no record yet.
      if (!list && listId === pending?.id) {
        target = await startNewShoppingList(db);
        if (pending?.name) await renameShoppingList(db, target, pending.name);
      }
      const { ids, change } = await addPlannedShopping(db, target, chosen);
      if (ids.length === 0) throw new MessageError('Die Einkaufsliste gibt es nicht mehr');
      const what = `${fmt0(ids.length)} ${ids.length === 1 ? 'Zutat' : 'Zutaten'}`;
      notifyChanged(db, what, change, { message: `${what} auf „${listName}“ gesetzt` });
      onClose();
    });

  return (
    <>
      <DialogBody className="grid-cols-[13rem_minmax(0,1fr)] gap-6 overflow-hidden">
        <div className="-mx-1 grid min-h-0 content-start gap-5 overflow-y-auto px-1">
          <Field label="Tage">
            <div className="-mx-4">
              {offered.map((d) => (
                <CheckboxRow
                  key={d}
                  className="text-sm"
                  checked={!off.has(d)}
                  onCheckedChange={(on) => {
                    const next = new Set(off);
                    if (on) next.delete(d);
                    else next.add(d);
                    setOff(next);
                  }}
                  label={
                    <span className="tabular flex justify-between gap-2">
                      <span>{fmtWeekdayDot(d)}</span>
                      <span className="text-muted-foreground">
                        {countOn(d)} {countOn(d) === 1 ? 'Meal' : 'Meals'}
                      </span>
                    </span>
                  }
                />
              ))}
              {plan && offered.length === 0 && (
                <p className="px-4 text-sm text-muted-foreground">Noch nichts geplant</p>
              )}
            </div>
          </Field>
          <Field label="Liste">
            {(id) => (
              <div className="grid gap-2">
                <Select value={listId} onValueChange={setPicked}>
                  <SelectTrigger aria-labelledby={id} className="w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {lists.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {shoppingListName(l)}
                      </SelectItem>
                    ))}
                    {pending && !lists.some((l) => l.id === pending.id) && (
                      <SelectItem value={pending.id}>{pending.name || UNNAMED_SHOPPING_LIST}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                <NewName
                  label="Neue Liste"
                  field="Name der Liste"
                  onAdd={(name) => {
                    const next = { id: uuidv7(), name };
                    setPending(next);
                    setPicked(next.id);
                  }}
                />
              </div>
            )}
          </Field>
        </div>
        <div className="min-h-0 overflow-y-auto">
          <div className="gap-3 md:columns-2">
            {groupPlanLines(rows ?? []).map(({ group, lines }) => {
              const every = lines.every(isOn);
              const title = group ?? 'Ohne Gruppe';
              return (
                <Section
                  key={title}
                  title={title}
                  className="mb-3 break-inside-avoid-column"
                  action={
                    <TextLink
                      tone="quiet"
                      aria-label={`${title} ${every ? 'abwählen' : 'auswählen'}`}
                      onClick={() =>
                        turn(
                          lines.map((l) => l.key),
                          !every,
                        )
                      }
                    >
                      {every ? 'Keine' : 'Alle'}
                    </TextLink>
                  }
                >
                  <SectionBody className="gap-0 px-0">
                    {lines.map((r) => (
                      <CheckboxRow
                        key={r.key}
                        className={cn('break-inside-avoid text-sm', !isOn(r) && 'text-muted-foreground')}
                        checked={isOn(r)}
                        onCheckedChange={(on) => turn([r.key], on)}
                        label={
                          <span className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate" title={r.name}>
                              {r.name}
                            </span>
                            {r.listed && <Badge variant="outline">schon auf der Liste</Badge>}
                            {r.amount && <span className="tabular shrink-0 font-medium">{r.amount}</span>}
                          </span>
                        }
                        hint={
                          <span className="block truncate">
                            {r.dishes
                              .map((d) => `${d.name} ${d.days.map(fmtWeekdayShort).join(' ')}`)
                              .join(', ')}
                          </span>
                        }
                      />
                    ))}
                  </SectionBody>
                </Section>
              );
            })}
          </div>
          {rows?.length === 0 && (
            <EmptyState title={chosenDays.length === 0 ? 'Kein Tag gewählt' : 'Nichts zu kaufen'} />
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button busy={busy} disabled={chosen.length === 0} onClick={() => void add()}>
          {fmt0(chosen.length)} {chosen.length === 1 ? 'Zutat' : 'Zutaten'} hinzufügen
        </Button>
      </DialogFooter>
    </>
  );
}
