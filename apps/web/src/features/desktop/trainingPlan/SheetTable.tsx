/** The sheet of one unit: what was planned and done, today first, the earlier days beside it. */
import { readyForMore, runTime, timerState, type PlanUnit, type TrainingPlan } from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { SheetGrid, type SheetBlock } from '@/components/desktop/SheetGrid';
import { InlineName } from '@/components/desktop/InlineName';
import { HeadMenu, type HeadMenuItem } from '@/components/HeadMenu';
import { IconAdd, IconRemove, IconTrendUp } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useDb } from '@/app/session';
import * as tp from '@/db/trainingPlan';
import type { PlanSessions } from '@/hooks/trainingPlan';
import type { Change } from '@/db/dexie';
import { fmtDayDot } from '@/lib/format';
import { notifyChanged } from '@/lib/notifyChanged';
import { DurationCell } from './DurationCell';
import { ExerciseName } from './ExerciseName';
import { ExerciseNameDialog } from './ExerciseNameDialog';
import { pastCells } from './PastCells';
import { PastHead } from './PastHead';
import { buildGroups, dayNote, daysOf, type Day, type Group } from './sheetModel';
import { setName, todayCells, todayNote } from './TodayColumn';
import { useNow } from './useNow';
import { useSetWrites, type InTurn } from './useSetWrites';

export function SheetTable({
  plan,
  unit,
  sessions,
  today,
  inTurn,
}: {
  plan: TrainingPlan;
  unit: PlanUnit;
  sessions: PlanSessions;
  today: string;
  inTurn: InTurn;
}) {
  const db = useDb();
  const ref: tp.TodayOf = { planId: plan.id, unitId: unit.id, today };
  const writes = useSetWrites(ref, inTurn);
  const [menu, setMenu] = useState<string | null>(null);
  const [noting, setNoting] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<Group | null>(null);
  const [adding, setAdding] = useState(false);

  const open = tp.openSessionOf(sessions.open, unit.id);
  const groups = buildGroups({ unit, open, past: sessions.past });
  const days = daysOf(unit.id, sessions.past, sessions.open, open);
  const date = open?.session.date ?? today;
  const finishedToday = !open && days.some((d) => d.session.date === today);

  /** Writes in turn; with `said` also the toast with "Rückgängig". */
  const write = (what: string, run: () => Promise<Change>, said?: string) =>
    void inTurn(async () => {
      const change = await run();
      if (said && change.length) notifyChanged(db, what, change, { message: said });
    });
  const back = (g: Group) => write(g.name, () => tp.skipExercise(db, ref, g.exerciseId, false));

  const menuItems = (g: Group): HeadMenuItem[] => {
    const name = `„${g.name}“`;
    const sets = g.keys.filter((k) => !k.startsWith('W')).length;
    const more: HeadMenuItem = {
      kind: 'add',
      label: 'Satz hinzufügen',
      onSelect: () => write(name, () => tp.changeSets(db, ref, g.exerciseId, 1)),
    };
    const less: HeadMenuItem = {
      kind: 'view',
      icon: IconRemove,
      label: 'Satz entfernen',
      disabled: sets < 2,
      onSelect: () =>
        write(name, () => tp.changeSets(db, ref, g.exerciseId, -1), `Satz von ${name} entfernt`),
    };
    if (g.kind === 'extra')
      return [
        more,
        less,
        {
          kind: 'destructive',
          label: 'Wieder entfernen',
          onSelect: () =>
            write(name, () => tp.removeAddedExercise(db, ref, g.exerciseId), `${name} entfernt`),
        },
      ];
    if (g.kind === 'orphan') return [more, less];
    const e = g.exercise!;
    return [
      g.row?.by
        ? {
            kind: 'undo',
            label: 'Ersatz zurücknehmen',
            onSelect: () =>
              write(
                name,
                () => tp.swapExercise(db, ref, e.id, null),
                `Ersatz von „${e.name}“ zurückgenommen`,
              ),
          }
        : { kind: 'edit', label: 'Heute ersetzen', onSelect: () => setReplacing(g) },
      g.skipped
        ? { kind: 'restore', label: 'Doch machen', onSelect: () => back(g) }
        : {
            kind: 'view',
            icon: IconRemove,
            label: 'Heute weglassen',
            disabled: !!g.row?.by,
            onSelect: () =>
              write(name, () => tp.skipExercise(db, ref, e.id, true), `„${e.name}“ heute weggelassen`),
          },
      more,
      less,
      { kind: 'edit', label: 'Notiz', toField: true, onSelect: () => setNoting(g.id) },
      ...(e.note
        ? [
            {
              kind: 'destructive' as const,
              label: 'Notiz löschen',
              onSelect: () =>
                write('Notiz', () => tp.changeExercise(db, plan.id, e.id, { note: '' }), 'Notiz gelöscht'),
            },
          ]
        : []),
    ];
  };

  const note = (g: Group): ReactNode => {
    if (g.kind === 'swap') return `statt ${g.exercise!.name}`;
    if (g.kind === 'extra') return 'nur heute';
    if (g.kind === 'orphan') return 'nicht mehr im Plan';
    const e = g.exercise!;
    if (noting === g.id)
      return (
        <InlineName
          name={e.note}
          label="Notiz"
          placeholder="Notiz"
          maxLength={500}
          onSave={(text) => write('Notiz', () => tp.changeExercise(db, plan.id, e.id, { note: text }))}
          onClose={() => setNoting(null)}
        />
      );
    return e.note || (e.alt ? `oder ${e.alt.name}` : e.perSide ? 'je Seite' : '');
  };

  const blocks: SheetBlock[] = groups.map((g, i) => {
    const e = g.exercise;
    const above = i > 0 ? groups[i - 1]!.exercise : undefined;
    const joined = g.kind === 'swap' || (g.kind === 'planned' && !!above?.superset);
    const bracket = g.kind !== 'planned' ? undefined : e?.superset ? 'top' : joined ? 'bottom' : undefined;
    const items = g.kind === 'stub' ? [] : menuItems(g);
    const notes = days.map((d) => [d, dayNote(g, d)] as const);
    const lines = g.lines.map((key) => ({
      id: key,
      mark: g.kind === 'stub' ? '' : key,
      warm: key.startsWith('W'),
      today: todayCells(g, key, writes),
      past: Object.fromEntries(
        days.flatMap((d, n) =>
          dayNote(g, d) ? [] : [[d.session.id, pastCells(g, d, days.slice(n + 1), key, setName(g, key))]],
        ),
      ),
    }));
    return {
      id: g.id,
      name: g.name,
      joined,
      bracket,
      today: todayNote(g, () => back(g)),
      past: Object.fromEntries(notes.flatMap(([d, n]) => (n ? [[d.session.id, pastNote(g, n)]] : []))),
      onContextMenu: items.length ? () => setMenu(g.id) : undefined,
      lead: [
        <span key="nr" className="tabular leading-5">
          {g.nr}
        </span>,
        <div key="name" className="flex items-start gap-1">
          <div className="min-w-0 flex-1 leading-6 font-medium">
            <ExerciseName
              name={g.kind === 'swap' ? `↳ ${g.name}` : g.name}
              struck={g.skipped || g.kind === 'stub'}
            />
            {g.lines.length > 1 && (
              <span className="block truncate text-xs leading-5 font-normal text-muted-foreground">
                {note(g)}
              </span>
            )}
          </div>
          {!!items.length && (
            <HeadMenu
              size="row"
              label={`Aktionen für ${g.name}`}
              items={items}
              open={menu === g.id}
              onOpenChange={(on) => setMenu(on ? g.id : null)}
            />
          )}
        </div>,
        <span key="target" className="tabular flex items-center gap-1 leading-5 whitespace-nowrap">
          {g.target}
          {g.kind === 'planned' && readyForMore(sessions.past, e!) && (
            <IconTrendUp role="img" aria-label="mehr Gewicht" className="size-4 text-good-text" />
          )}
        </span>,
      ],
      lines,
    };
  });

  return (
    <>
      <SheetGrid
        label={`${unit.code} ${unit.name}`.trim()}
        className="max-h-[calc(var(--page-fill)-46px-var(--page-gap))]"
        lead={[
          { title: 'Nr.', width: 40 },
          { title: 'Übung', width: 250 },
          { title: 'Ziel', width: 88 },
          { title: 'Satz', width: 40 },
        ]}
        today={{
          head:
            date !== today ? fmtDayDot(date) : finishedToday ? 'Nächstes Mal' : `Heute ${fmtDayDot(today)}`,
          foot: <TodayMinutes open={open} />,
        }}
        units={['kg', 'Wdh.']}
        days={days.map((d) => ({
          id: d.session.id,
          head: <PastHead session={d.session} />,
          foot: <DurationCell session={d.session} />,
        }))}
        blocks={blocks}
        foot="Dauer"
        resetKey={`${plan.id}:${unit.id}`}
        add={
          <Button
            variant="ghost"
            size="field"
            className="w-fit max-w-full justify-start"
            onClick={() => setAdding(true)}
          >
            <IconAdd aria-hidden />
            Übung nur heute hinzufügen
          </Button>
        }
      />
      {replacing && (
        <ExerciseNameDialog
          title={`„${replacing.name}“ ersetzen`}
          confirmLabel="Ersetzen"
          onClose={() => setReplacing(null)}
          onPick={({ name, clip }) => {
            const e = replacing.exercise!;
            write(
              `„${e.name}“`,
              () =>
                tp.swapExercise(db, ref, e.id, {
                  name,
                  clip,
                  from: e.from,
                  to: e.to,
                  seconds: e.seconds,
                }),
              `„${e.name}“ heute ersetzt`,
            );
          }}
        />
      )}
      {adding && (
        <ExerciseNameDialog
          title="Übung nur heute"
          confirmLabel="Hinzufügen"
          onClose={() => setAdding(false)}
          onPick={({ name }) =>
            write(
              `„${name}“`,
              async () =>
                (await tp.addExercise(db, ref, { name, sets: 2, from: 8, to: 12, seconds: false })).change,
              `„${name}“ heute dazu`,
            )
          }
        />
      )}
    </>
  );
}

function pastNote(g: Group, note: NonNullable<ReturnType<typeof dayNote>>): ReactNode {
  if (note.text === 'weggelassen') return 'weggelassen';
  return (
    <span className="grid">
      <span>ersetzt</span>
      {g.kind === 'planned' && <span className="text-foreground">{note.by}</span>}
    </span>
  );
}

function TodayMinutes({ open }: { open: Day | undefined }) {
  const at = useNow(timerState(open?.session.log) === 'running');
  const run = open ? runTime(open.session, at) : 0;
  return run ? `${Math.round(run / 60_000)} min` : null;
}
