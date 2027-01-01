/** The sheet of one unit: what was planned and done, today first, the earlier days beside it. */
import {
  exerciseNote,
  noteWithoutSide,
  readyForMore,
  runTime,
  setLabel,
  shownSets,
  timerState,
  type PlanUnit,
  type TrainingPlan,
  type TrainingSession,
} from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { SheetGrid, SheetNote, type SheetBlock, type SheetLine } from '@/components/desktop/SheetGrid';
import { InlineName } from '@/components/desktop/InlineName';
import { HeadMenu, type HeadMenuItem } from '@/components/HeadMenu';
import { IconAdd, IconRemove, IconTrendUp } from '@/components/icons';
import { InlineTarget } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { useDb } from '@/app/session';
import * as tp from '@/db/trainingPlan';
import { useChangedPlaces, type PlanSessions } from '@/hooks/trainingPlan';
import type { Change } from '@/db/dexie';
import { fmtDayDot } from '@/lib/format';
import { notifyChanged } from '@/lib/notifyChanged';
import { cn } from '@/lib/utils';
import { DurationCell } from './DurationCell';
import { ExerciseName } from './ExerciseName';
import { ExerciseNameDialog } from './ExerciseNameDialog';
import { pastCells, type PastWrite } from './PastCells';
import { PastHead, PastMenu } from './PastHead';
import { BusyDialog, LogDialog } from './PastWindows';
import { buildGroups, dayNote, daysOf, withFormer, type Day, type Group, once } from './sheetModel';
import { SwapDialog } from './SwapDialog';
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

  const [logOf, setLogOf] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [swapOf, setSwapOf] = useState<{ sessionId: string; exerciseId: string } | null>(null);
  const changed = useChangedPlaces();
  const code = unit.code || unit.name;

  const open = tp.openSessionOf(sessions.open, unit.id);
  const days = daysOf(unit.id, sessions.past, sessions.open, open);
  const { groups, former, others } = withFormer(buildGroups({ unit, open, past: sessions.past }), days);
  const date = open?.session.date ?? today;
  const finishedToday = !open && days.some((d) => d.session.date === today);

  /** Writes in turn; with `said` also the toast with "Rückgängig". */
  const write = (what: string, run: () => Promise<Change>, said?: string) =>
    void inTurn(async () => {
      const change = await run();
      if (said && change.length) notifyChanged(db, what, change, { message: said });
    });
  const back = (g: Group) => write(g.name, () => tp.skipExercise(db, ref, g.exerciseId, false));

  const onDay = (s: TrainingSession) => fmtDayDot(s.date);
  const typePast: PastWrite = (g, day, exerciseId, key, typed) =>
    write(
      `„${g.name}“`,
      () => tp.typeSet(db, day.session.id, exerciseId, key, typed),
      `„${g.name}“, ${setLabel(key)} am ${onDay(day.session)} geändert`,
    );
  const setMinutes = (s: TrainingSession, minutes: number | null) =>
    write('Dauer', () => tp.editMinutes(db, s.id, minutes), `Dauer am ${onDay(s)} geändert`);

  /** Goes on with a finished session. An open one nobody ticked or timed gives way, another is asked about. */
  const resume = (sessionId: string, finish = false) =>
    void inTurn(async () => {
      const other = tp.openSessionOf(await tp.readOpen(db, plan.id), unit.id);
      const begun =
        !!other &&
        (!!other.session.log?.length ||
          !!other.session.baseMs ||
          other.rows.some((r) => Object.values(r.by?.sets ?? r.sets).some((c) => c.done)));
      if (begun && !finish) return setBusy(sessionId);
      const first = !other
        ? []
        : begun
          ? await tp.finishSession(db, ref, { takeAll: false, today })
          : await tp.deleteSession(db, other.session.id);
      const change = [...first, ...(await tp.reopenSession(db, sessionId, { today }))];
      const name = `„${code}“`;
      if (change.length) notifyChanged(db, name, change, { message: `${name} läuft weiter` });
    });

  const saveNote = (exerciseId: string, text: string) =>
    write(
      'Notiz',
      () => tp.setNote(db, plan.id, exerciseId, text),
      text ? 'Notiz geändert' : 'Notiz gelöscht',
    );

  const menuItems = (g: Group): HeadMenuItem[] => {
    const name = `„${g.name}“`;
    const more: HeadMenuItem = {
      kind: 'add',
      label: 'Satz hinzufügen',
      onSelect: () =>
        write(name, () => tp.changeSets(db, ref, g.exerciseId, 1), `Satz zu ${name} hinzugefügt`),
    };
    if (g.kind === 'extra')
      return [
        more,
        {
          kind: 'destructive',
          label: 'Wieder entfernen',
          onSelect: () =>
            write(name, () => tp.removeAddedExercise(db, ref, g.exerciseId), `${name} entfernt`),
        },
      ];
    if (g.kind === 'orphan') return [more];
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
      // The line of a replacement says what it stands for.
      ...(g.kind === 'planned'
        ? [{ kind: 'edit' as const, label: 'Notiz', toField: true, onSelect: () => setNoting(g.id) }]
        : []),
      ...(g.kind === 'planned' && (e.perSide ? noteWithoutSide(e.note) : e.note)
        ? [
            {
              kind: 'destructive' as const,
              label: 'Notiz löschen',
              onSelect: () => saveNote(e.id, ''),
            },
          ]
        : []),
    ];
  };

  const note = (g: Group): ReactNode => {
    if (g.kind === 'swap') return `statt ${g.exercise!.name}`;
    if (g.kind === 'extra') return 'nur heute';
    if (g.kind === 'orphan') return 'nicht mehr im Plan';
    if (g.kind === 'former' || g.kind === 'stub') return null;
    const e = g.exercise!;
    const text = exerciseNote(e);
    if (noting === g.id)
      return (
        <InlineName
          name={text}
          clearable
          label="Notiz"
          placeholder="Notiz"
          maxLength={500}
          onSave={(next) => saveNote(e.id, next)}
          onClose={() => setNoting(null)}
        />
      );
    const alt = e.alt && `oder ${e.alt.name}`;
    if (!text) return alt;
    return (
      <span className="flex items-center gap-2">
        <InlineTarget
          small
          className="min-w-0"
          aria-label={`Notiz zu ${g.name}: ${text}`}
          title={text}
          onClick={() => setNoting(g.id)}
        >
          <span className="-mx-0.5 truncate px-0.5">{text}</span>
        </InlineTarget>
        {alt && <span className="min-w-0 truncate">{alt}</span>}
      </span>
    );
  };

  /** One text over all sets of an earlier day, with what can be done with it. */
  const pastNote = (g: Group, day: Day, note: NonNullable<ReturnType<typeof dayNote>>): ReactNode => {
    const said = `„${g.name}“ am ${onDay(day.session)}`;
    const id = day.session.id;
    const by = note.text === 'ersetzt';
    return (
      <SheetNote
        label={`${said}: ${note.text}`}
        items={
          by
            ? [
                {
                  label: 'Werte ändern',
                  onSelect: () => setSwapOf({ sessionId: id, exerciseId: g.exerciseId }),
                },
                {
                  label: 'Ersatz zurücknehmen',
                  onSelect: () =>
                    write(
                      said,
                      () => tp.swapExercise(db, id, g.exerciseId, null),
                      `Ersatz von ${said} zurückgenommen`,
                    ),
                },
              ]
            : [
                {
                  label: 'Weglassen zurücknehmen',
                  onSelect: () =>
                    write(
                      said,
                      () => tp.skipExercise(db, id, g.exerciseId, false),
                      `${said} nicht mehr weggelassen`,
                    ),
                },
              ]
        }
      >
        <span>{note.text}</span>
        {by && g.kind === 'planned' && <span className="text-foreground">{note.by}</span>}
      </SheetNote>
    );
  };

  const block = (g: Group, i: number, all: readonly Group[]): SheetBlock => {
    const e = g.exercise;
    const above = i > 0 ? all[i - 1]!.exercise : undefined;
    const joined = g.kind === 'swap' || (g.kind === 'planned' && !!above?.superset);
    const bracket = g.kind !== 'planned' ? undefined : e?.superset ? 'top' : joined ? 'bottom' : undefined;
    const items = g.kind === 'stub' || g.kind === 'former' ? [] : menuItems(g);
    const notes = days.map((d) => [d, dayNote(g, d)] as const);
    const below = note(g);
    const lines: SheetLine[] = g.lines.map((key) => ({
      id: key,
      mark: g.kind === 'stub' ? '' : key,
      warm: key.startsWith('W'),
      today: todayCells(g, key, writes),
      past: Object.fromEntries(
        days.flatMap((d, n) => {
          if (dayNote(g, d)) return [];
          const cells = pastCells(
            ...[g, d, days.slice(n + 1), key, setName(g, key)],
            changed?.get(d.session.id),
            typePast,
          );
          return cells ? [[d.session.id, cells]] : [];
        }),
      ),
    }));
    // What stands below the name needs a second line, also with one set.
    if (below && lines.length === 1) lines.push({ id: 'note', mark: '' });
    return {
      id: g.id,
      name: g.name,
      joined,
      bracket,
      today: todayNote(g, () => back(g)),
      past: Object.fromEntries(notes.flatMap(([d, n]) => (n ? [[d.session.id, pastNote(g, d, n)]] : []))),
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
            {below && (
              <span
                className={cn(
                  'block text-xs leading-5 font-normal text-muted-foreground',
                  typeof below === 'string' && 'truncate',
                )}
              >
                {below}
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
          {g.kind === 'planned' &&
            once(sessions.past, `ready|${JSON.stringify(e)}`, () => readyForMore(sessions.past, e!)) && (
              <IconTrendUp role="img" aria-label="mehr Gewicht" className="size-4 text-good-text" />
            )}
        </span>,
      ],
      lines,
    };
  };

  /** The exercises of one earlier day only, each with its name in the column of that day. */
  const more: SheetBlock = {
    id: 'others',
    name: 'Weitere',
    lead: [
      <span key="nr" className="tabular leading-5">
        {Math.max(0, ...groups.map((g) => parseInt(g.nr) || 0)) + 1}
      </span>,
      <span key="name" className="leading-6 font-medium">
        Weitere
      </span>,
      null,
    ],
    lines: [{ id: 'others', mark: '' }],
    past: Object.fromEntries(
      days.flatMap((d) => {
        const rows = others.get(d.session.id);
        if (!rows) return [];
        const names = rows.map((r) => (
          <SheetNote
            key={r.exerciseId}
            label={`„${shownSets(r).name}“ am ${onDay(d.session)}`}
            onOpen={() => setSwapOf({ sessionId: d.session.id, exerciseId: r.exerciseId })}
          >
            {shownSets(r).name}
          </SheetNote>
        ));
        return [[d.session.id, names]];
      }),
    ),
  };

  const dayOf = (id: string | null) => days.find((d) => d.session.id === id);
  const logged = dayOf(logOf);
  const swapped = swapOf && dayOf(swapOf.sessionId);
  const swapRow = swapped?.rows.find((r) => r.exerciseId === swapOf!.exerciseId);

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
        days={days.map((d) => {
          const s = d.session;
          const first = changed?.get(s.id);
          const key = `day:${s.id}`;
          return {
            id: s.id,
            head: (
              <PastHead
                session={s}
                marked={days.map((x) => x.session.date)}
                first={first?.get('date')}
                today={today}
                onDate={(date) =>
                  write('Datum', () => tp.editDate(db, s.id, date), `Datum ${onDay(s)} geändert`)
                }
              />
            ),
            menu: (
              <PastMenu
                session={s}
                open={menu === key}
                onOpenChange={(on) => setMenu(on ? key : null)}
                onResume={() => resume(s.id)}
                onDelete={() =>
                  write('Termin', () => tp.deleteSession(db, s.id), `Training vom ${onDay(s)} gelöscht`)
                }
              />
            ),
            foot: <DurationCell session={s} first={first?.get('time')} onOpen={() => setLogOf(s.id)} />,
            onContextMenu: () => setMenu(key),
          };
        })}
        blocks={[...groups.map(block), ...(others.size ? [more] : [])]}
        fold={{ title: 'Frühere Übungen', blocks: former.map(block) }}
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
          replaces={replacing.exercise}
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
      {logged && (
        <LogDialog
          name={unit.name || code}
          session={logged.session}
          rows={[...logged.rows]}
          first={changed?.get(logged.session.id)?.get('time')}
          onMinutes={(m) => setMinutes(logged.session, m)}
          onChange={async (edit, said) =>
            !!(await inTurn(async () => {
              const change = await tp.editLog(db, logged.session.id, edit);
              if (change.length) notifyChanged(db, 'Verlauf', change, { message: said });
              return change.length > 0;
            }))
          }
          onClose={() => setLogOf(null)}
        />
      )}
      {busy && <BusyDialog code={code} onFinish={() => resume(busy, true)} onClose={() => setBusy(null)} />}
      {swapOf && swapRow && (
        <SwapDialog
          row={swapRow}
          onType={(key, typed) =>
            write(
              `„${shownSets(swapRow).name}“`,
              () => tp.typeSet(db, swapOf.sessionId, swapOf.exerciseId, key, typed),
              `„${shownSets(swapRow).name}“, ${setLabel(key)} am ${onDay(swapped!.session)} geändert`,
            )
          }
          onClose={() => setSwapOf(null)}
        />
      )}
      {adding && (
        <ExerciseNameDialog
          title="Übung nur heute"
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

function TodayMinutes({ open }: { open: Day | undefined }) {
  const at = useNow(timerState(open?.session.log) === 'running');
  const run = open ? runTime(open.session, at) : 0;
  return run ? `${Math.round(run / 60_000)} min` : null;
}
