import { addDays, dateRange, type ISODate } from '@ft/shared';
import { useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from 'react';
import { ActionTile } from '@/components/ActionTile';
import { AmountField } from '@/components/desktop/AmountField';
import { CalendarHeatmap, HeatScale } from '@/components/desktop/CalendarHeatmap';
import { CalendarRoll, ROLL_ROW, useRollFocus } from '@/components/desktop/CalendarRoll';
import { CardColumns, LoneCard } from '@/components/desktop/CardColumns';
import { ChartTooltip } from '@/components/desktop/ChartTooltip';
import { CompareTable } from '@/components/desktop/CompareTable';
import { ColumnChart } from '@/components/desktop/ColumnChart';
import { DashBody, DashCard, DashGrid } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { DateMenu } from '@/components/desktop/DateMenu';
import { DayStrip } from '@/components/desktop/DayStrip';
import { DayNav, WeekNav } from '@/components/desktop/DayNav';
import { DesktopPage, DesktopPageTools } from '@/components/desktop/DesktopPage';
import { DetailBlock, DetailPanel } from '@/components/desktop/DetailPanel';
import { dragRows, rowBelow } from '@/components/desktop/drag';
import { FieldCheck } from '@/components/desktop/FieldCheck';
import { FileDrop } from '@/components/FileDrop';
import { FillCard } from '@/components/desktop/FillCard';
import { PhotoArrows } from '@/components/desktop/PhotoArrows';
import { PhotoPanes } from '@/components/desktop/PhotoPanes';
import { SizeSlider } from '@/components/desktop/SizeSlider';
import { TrendStrip } from '@/components/desktop/TrendStrip';
import { GlucoseChart, GlucoseStrip } from '@/components/desktop/GlucoseChart';
import { GoalTile } from '@/components/desktop/GoalTile';
import { GrainSwitch } from '@/components/desktop/GrainSwitch';
import { HeadDate } from '@/components/desktop/HeadDate';
import { InlineName } from '@/components/desktop/InlineName';
import { Kbd, MOD } from '@/components/desktop/Kbd';
import { numberColumn } from '@/components/desktop/listColumns';
import { ListTile } from '@/components/desktop/ListTile';
import { SidePlace } from '@/components/desktop/SidePlace';
import { NewName } from '@/components/desktop/NewName';
import { PageToolsContext } from '@/components/desktop/pageTools';
import { Movable } from '@/components/desktop/Movable';
import { PageCard } from '@/components/desktop/PageCard';
import { PageTiles } from '@/components/desktop/PageTiles';
import { PanelStack } from '@/components/desktop/PanelStack';
import { PartsCard } from '@/components/desktop/PartsCard';
import { PhoneScreen } from '@/components/desktop/PhoneScreen';
import { PeriodControls } from '@/components/desktop/PeriodControls';
import { PeriodProvider } from '@/components/desktop/period';
import { PhotoStage } from '@/components/desktop/PhotoStage';
import { usePick } from '@/components/desktop/pick';
import { PickArea } from '@/components/desktop/PickArea';
import { PickScreen } from '@/components/desktop/PickScreen';
import { PlanBar } from '@/components/desktop/PlanBar';
import { PickList } from '@/components/desktop/PickList';
import { SteadyColumns } from '@/components/desktop/SteadyColumns';
import {
  AddRow,
  FoldButton,
  PickRow,
  pickRowContent,
  PickTable,
  SumRow,
  WideRow,
} from '@/components/desktop/PickTable';
import { DropButton } from '@/components/desktop/DropButton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/desktop/Popover';
import { RankBars } from '@/components/desktop/RankBars';
import { Exercise3D } from '@/components/desktop/Exercise3D';
import { PauseColumn, PlanBoard, PlanColumn, PlanRow } from '@/components/desktop/PlanColumn';
import { RowBox } from '@/components/desktop/RowBox';
import { SearchNav } from '@/components/desktop/SearchNav';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { SideNav, SideNavGroup, SideNavItem, SideNavStatus } from '@/components/desktop/SideNav';
import { Sparkline } from '@/components/desktop/Sparkline';
import {
  BandDot,
  SheetCell,
  SheetDate,
  SheetGrid,
  SheetNote,
  SheetTick,
  SheetValues,
} from '@/components/desktop/SheetGrid';
import { StepTabs } from '@/components/desktop/StepTabs';
import { HeadMenu } from '@/components/HeadMenu';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StatTile } from '@/components/desktop/StatTile';
import { SwatchCheck } from '@/components/desktop/SwatchCheck';
import { TimeChart } from '@/components/desktop/TimeChart';
import {
  WeekGrid,
  WeekGridAdd,
  WeekGridAmount,
  WeekGridBand,
  WeekGridCard,
  WeekGridCell,
  WeekGridFoot,
  WeekGridHead,
  WeekGridRow,
} from '@/components/desktop/WeekGrid';
import { IconCopy, IconDiary, IconLibrary, IconSynced, IconWeight } from '@/components/icons';
import { MonthGrid, MonthWeekdays } from '@/components/MonthGrid';
import { Page, Section, SectionBody } from '@/components/Page';
import { TextField } from '@/components/Field';
import { RowTitle } from '@/components/RowTitle';
import { InlineTarget } from '@/components/tappable';
import { SwipeRow } from '@/components/SwipeRow';
import { Button } from '@/components/ui/button';
import { today } from '@/lib/day';
import { firstOfMonth, monthOf, monthRows, monthsOfYear, type Month } from '@/lib/calendar';
import { fmt0, fmtDayDot, fmtGrams, fmtMonth, fmtWeekdayShort } from '@/lib/format';
import { notify, notifyCopied } from '@/lib/notify';
import { cn } from '@/lib/utils';

/**
 * The desktop building blocks of the gallery, with invented figures. Its own chunk: `DesignPage` loads it on a computer
 * with a wide window only, so a phone never does.
 */

/** A fixed pattern, so the gallery looks the same every time. */
const wave = (i: number, base: number, swing: number) => Math.round(base + swing * Math.sin(i * 1.3));
/** Every 10 minutes, without values between 15:00 and 17:00. */
const GLUCOSE = Array.from({ length: 144 }, (_, i) => ({
  min: i * 10,
  mmol: 7 + 2 * Math.sin(i / 9),
})).filter((p) => p.min < 900 || p.min > 1020);
const GLUCOSE_MEALS = [
  { id: 'breakfast', min: 480, name: 'Frühstück', carbs: 60 },
  { id: 'dinner', min: 1140, name: 'Abendessen', carbs: 80 },
];

interface Food {
  id: string;
  name: string;
  kcal: number;
  protein: number;
}
const FOODS: Food[] = [
  { id: 'a', name: 'Haferflocken', kcal: 370, protein: 13 },
  { id: 'b', name: 'Magerquark', kcal: 68, protein: 12 },
  { id: 'c', name: 'Banane', kcal: 93, protein: 1 },
];
const COLUMNS: TableColumn<Food>[] = [
  { key: 'name', label: 'Name', cell: (f) => f.name, sort: (f) => f.name },
  {
    key: 'kcal',
    label: 'Energie',
    unit: 'kcal',
    cell: (f) => fmt0(f.kcal),
    sort: (f) => f.kcal,
    align: 'right',
  },
  {
    key: 'protein',
    label: 'Protein',
    unit: 'g',
    cell: (f) => f.protein,
    sort: (f) => f.protein,
    align: 'right',
  },
];

function Block({ name, use, children }: { name: string; use: string; children: ReactNode }) {
  return (
    <div className="border-t border-border/70 px-4 py-3 first:border-t-0">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
        <code className="text-xs font-semibold">{name}</code>
        <span className="min-w-0 text-xs text-muted-foreground">{use}</span>
      </div>
      {children}
    </div>
  );
}

function ColumnsExample() {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <SteadyColumns
      minWidth={180}
      items={['Obst', 'Kühlregal', 'Vorrat'].map((title, i) => ({
        key: title,
        size: i + 1,
        node: (
          <PickArea key={title} match="[data-section-head]" onPick={() => setPicked(title)}>
            <Section title={title} className="mb-0">
              <SectionBody>{picked === title ? 'Gewählt' : 'Kopf anklicken'}</SectionBody>
            </Section>
          </PickArea>
        ),
      }))}
    />
  );
}

function WeekGridExample() {
  const days = dateRange('2026-12-14', '2026-12-20');
  const [chosen, setChosen] = useState<string | null>(null);
  const [weighing, setWeighing] = useState(false);
  const [grams, setGrams] = useState(250);
  const card = (id: string) => ({
    id,
    chosen: chosen === id,
    marked: false,
    onPress: () => {},
    onClick: () => {
      setChosen(id);
      return false;
    },
    onKeyDown: () => {},
  });
  return (
    <WeekGrid label="Beispielwoche">
      <WeekGridBand head>
        {days.map((d, i) => (
          <WeekGridHead
            key={d}
            day={d}
            title={fmtWeekdayShort(d)}
            subtitle={fmtDayDot(d)}
            today={i === 1}
            menu={null}
          />
        ))}
      </WeekGridBand>
      <WeekGridRow name="Mittagessen">
        {days.map((d, i) => (
          <WeekGridCell
            key={d}
            label={`Mittagessen, ${fmtDayDot(d)}`}
            cell={`demo:${d}`}
            day={d}
            today={i === 1}
            low
          >
            {i === 0 && (
              <>
                <WeekGridCard
                  {...card('eaten')}
                  kind="eaten"
                  name="Linsen-Eintopf"
                  label="Linsen-Eintopf, gegessen"
                  figures={['620 kcal']}
                  head={{ overline: 'Mo. 14.12. Mittagessen' }}
                  actions={[
                    { label: 'Kopieren', icon: IconCopy, onSelect: () => notifyCopied('Linsen-Eintopf') },
                  ]}
                />
                <WeekGridCard
                  {...card('missed')}
                  kind="missed"
                  name="Chili"
                  label="Chili, geplant"
                  head={{ overline: 'Mo. 14.12. Mittagessen' }}
                  actions={[{ label: 'Kopieren', icon: IconCopy, onSelect: () => notifyCopied('Chili') }]}
                />
              </>
            )}
            {i === 1 && (
              <WeekGridCard
                {...card('planned')}
                kind="planned"
                name="Skyr"
                label="Skyr, geplant"
                figures={['160 kcal', '28 g P']}
                amount={weighing ? null : `${grams} g`}
                head={{ overline: 'Di. 15.12. Mittagessen', subtitle: `${grams} g` }}
                actions={[
                  {
                    label: 'Menge ändern',
                    icon: IconWeight,
                    toField: true,
                    onSelect: () => setWeighing(true),
                  },
                ]}
                field={
                  weighing && (
                    <WeekGridAmount
                      label="Menge, Skyr"
                      value={grams}
                      unit="g"
                      onSave={setGrams}
                      onClose={() => setWeighing(false)}
                    />
                  )
                }
              />
            )}
            {i === 2 && (
              <WeekGridCard
                {...card('note')}
                kind="note"
                name="Essen bei Freunden"
                label="Essen bei Freunden, Notiz"
                head={{ overline: 'Mi. 16.12. Mittagessen' }}
                actions={[{ label: 'Kopieren', icon: IconCopy, onSelect: () => notifyCopied('Notiz') }]}
              />
            )}
            {i > 0 && (
              <WeekGridAdd
                where={`Mittagessen, ${fmtDayDot(d)}`}
                quiet={i < 3}
                placing={i === 6}
                onAdd={() => notify.success('Planen')}
              />
            )}
          </WeekGridCell>
        ))}
      </WeekGridRow>
      <WeekGridBand name="Kalorien">
        {days.map((d, i) => (
          <WeekGridFoot
            key={d}
            day={d}
            today={i === 1}
            format={fmt0}
            note={i > 1 ? 'im Ziel' : null}
            figures={[
              {
                label: 'Kalorien',
                unit: 'kcal',
                color: 'kcal',
                eaten: i === 0 ? 1900 : 0,
                planned: i === 0 ? 0 : wave(i, 1900, 300),
                preview: i === 4 ? 250 : 0,
                goal: 2100,
              },
            ]}
          />
        ))}
      </WeekGridBand>
    </WeekGrid>
  );
}

function RollMonth({
  month,
  day,
  today: now,
  onPick,
}: {
  month: Month;
  day: ISODate;
  today: ISODate;
  onPick: (date: ISODate) => void;
}) {
  const focus = useRollFocus();
  return (
    <div className="px-1">
      <MonthGrid
        month={month}
        today={now}
        selected={monthOf(day) === month ? day : null}
        variant="ringArc"
        marks={undefined}
        onPick={onPick}
        onLeave={(d) => focus(monthOf(d), `[data-date="${d}"]`)}
      />
    </div>
  );
}

/** What is typed stays when the page moves between the fixed area and the free one. */
function PanelDemo() {
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const [covered, setCovered] = useState(false);
  const [name, setName] = useState('Haferflocken');
  return (
    <>
      <Button variant="outline" onClick={() => setCovered(!covered)}>
        {covered ? 'Daneben zeigen' : 'Über den Details zeigen'}
      </Button>
      <div className="mt-2 flex h-40 gap-3">
        <PanelStack place={setPlace} covered={covered}>
          <p className="text-sm">Details</p>
        </PanelStack>
        <Movable
          host={covered ? place : null}
          frame={(content) => <div className="min-w-0 flex-1">{content}</div>}
        >
          <TextField label="Name" value={name} onChange={setName} />
        </Movable>
      </div>
    </>
  );
}

/** The page's own name and footer go into the head of the card. */
function PageCardDemo() {
  const [name, setName] = useState('Haferflocken');
  return (
    <PageCard
      title="Name ändern"
      path="/design"
      dirty={name !== 'Haferflocken'}
      onDiscard={() => setName('Haferflocken')}
    >
      <Page title="Name" footer={<Button disabled={name === 'Haferflocken'}>Speichern</Button>}>
        <Section>
          <SectionBody>
            <TextField label="Name" value={name} onChange={setName} />
          </SectionBody>
        </Section>
      </Page>
    </PageCard>
  );
}

const demoSection = (text: string) => (
  <Section aria-label={text}>
    <SectionBody>{text}</SectionBody>
  </Section>
);
function PageTilesDemo() {
  return (
    <PageTiles title="Schritte" path="/design" dirty={false} onDiscard={() => {}}>
      <Page title="Schritte">
        <Section title="Apple Health">
          <SectionBody>nicht eingerichtet</SectionBody>
        </Section>
        <Section title="Eintragen ab">
          <SectionBody>1000 Schritte</SectionBody>
        </Section>
      </Page>
    </PageTiles>
  );
}
function SearchNavDemo() {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState('Tagebuch');
  return (
    <SearchNav
      label="Bereiche (Beispiel)"
      searchLabel="Bereiche durchsuchen"
      scrollKey="design-areas"
      query={query}
      onQuery={setQuery}
      items={[
        { label: 'Tagebuch', icon: IconDiary },
        { label: 'Gewicht', icon: IconWeight },
      ]
        .filter((i) => i.label.toLowerCase().includes(query.toLowerCase()))
        .map((i) => ({ ...i, key: i.label, current: i.label === at, onOpen: () => setAt(i.label) }))}
    />
  );
}

/** Its own state: a month rolled or a day picked draws nothing else of the gallery anew. */
function RollExample() {
  const now = today();
  const [day, setDay] = useState(now);
  return (
    <div className="flex h-96 w-80 max-w-full flex-col">
      <CalendarRoll
        ids={monthsOfYear(Number(now.slice(0, 4)))}
        start={monthOf(now)}
        follow={{ id: monthOf(day), selector: `[data-date="${day}"]` }}
        label={(m) => fmtMonth(firstOfMonth(m))}
        head={<MonthWeekdays className="px-1 text-muted-foreground" />}
        height={(m) => monthRows(m).length * ROLL_ROW}
      >
        {(m) => <RollMonth month={m} day={day} today={now} onPick={setDay} />}
      </CalendarRoll>
    </div>
  );
}

interface SampleRow {
  id: string;
  meal: string;
  name: string;
  grams: number;
  /** Per 100 g. */
  kcal: number;
  protein: number;
  /** The names of its ingredients, when it unfolds. */
  parts?: string[];
}
const SAMPLE_MEALS = ['Frühstück', 'Mittagessen'];
const SAMPLE_ROWS: SampleRow[] = [
  { id: 'oats', meal: 'Frühstück', name: 'Haferflocken', grams: 60, kcal: 370, protein: 13 },
  { id: 'banana', meal: 'Frühstück', name: 'Banane', grams: 120, kcal: 93, protein: 1 },
  {
    id: 'bowl',
    meal: 'Mittagessen',
    name: 'Bowl',
    grams: 450,
    kcal: 140,
    protein: 8,
    parts: ['Reis', 'Hähnchen'],
  },
];
/** The columns of the sample table, the same widths as its `colgroup`. */
const SAMPLE_GRID = 'grid grid-cols-[minmax(0,1fr)_5rem_3.25rem_3.25rem_2.75rem]';
const per = (row: SampleRow, value: number) => (row.grams * value) / 100;

/** A table as the diary's, on sample rows that live in this component only: nothing is written. */
const LIST_COLUMNS = [numberColumn<SampleRow>('grams', 'Menge', 'g', 6, (f) => f.grams)];
const listKey = (f: SampleRow) => f.id;
const listName = (f: SampleRow) => f.name;
const notPinned = () => false;
const unused = () => ({ count: 0, last: null });
const noNutrient = () => null;

function ListExample() {
  const [query, setQuery] = useState('');
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  return (
    <ListTile
      label="Lebensmittel"
      total={SAMPLE_ROWS.length}
      rows={SAMPLE_ROWS.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))}
      rowKey={listKey}
      rowName={listName}
      pinned={notPinned}
      columns={LIST_COLUMNS}
      usage={unused}
      today={today()}
      nutrient={noNutrient}
      search={{ label: 'Beispiele suchen', placeholder: 'Name', value: query, onChange: setQuery }}
      add={{ label: 'Neues Beispiel', onAdd: () => notify.success('Neu') }}
      selection={{ keys: marked, onChange: setMarked }}
      actions={[{ kind: 'copy', label: 'Kopieren', onSelect: () => notify.success('Kopiert') }]}
      onOpen={(f) => setChosen(f.id)}
      selected={chosen}
      empty="Noch keine Beispiele"
    />
  );
}

function TableExample() {
  const [rows, setRows] = useState(SAMPLE_ROWS);
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const pick = usePick({ selected: marked, onChange: setMarked, chosen });
  const sum = (value: (row: SampleRow) => number) => fmt0(rows.reduce((s, r) => s + per(r, value(r)), 0));
  const drag = (e: PointerEvent<HTMLTableRowElement>, row: SampleRow) => {
    pick.press(e, row.id);
    const source = e.currentTarget;
    const scroller = source.closest('table')?.parentElement;
    if (!scroller) return;
    dragRows<{ meal: string; before: string | null }>(e.nativeEvent, {
      item: { name: row.name, detail: `${fmt0(row.grams)} g` },
      scroller,
      sources: [source],
      free: marked.size > 0,
      aim: (under, y) => {
        const zone = under?.closest<HTMLElement>('[data-meal]');
        const meal = zone?.dataset.meal;
        if (!zone || !meal) return null;
        const own = [...zone.querySelectorAll<HTMLElement>('[data-pick]:not([data-part])')];
        const below = rowBelow(
          own.map((el) => {
            const { top, height } = el.getBoundingClientRect();
            return { el, top, height };
          }),
          y,
        );
        const last = [...zone.querySelectorAll<HTMLElement>('tr')].at(-1);
        return {
          target: { meal, before: below?.el.dataset.pick ?? null },
          name: meal,
          zone,
          insert: below ? { row: below.el, at: 'before' } : last && { row: last, at: 'end' },
        };
      },
      onDrop: ({ meal, before }) =>
        setRows((was) => {
          if (before === row.id) return was;
          const rest = was.filter((r) => r.id !== row.id);
          const at = rest.findIndex((r) => r.id === before);
          return rest.toSpliced(at < 0 ? rest.length : at, 0, { ...row, meal });
        }),
    });
  };

  return (
    <div className="flex h-96 flex-col">
      <PickTable
        label="Beispieltabelle"
        place="design"
        columns={[
          { label: 'Eintrag' },
          { label: 'Menge', width: 'w-20' },
          { label: 'kcal', width: 'w-13' },
          { label: 'Protein', width: 'w-13' },
        ]}
      >
        {SAMPLE_MEALS.map((meal) => (
          <tbody key={meal} data-meal={meal}>
            <WideRow columns={5}>
              <p className="px-4 pt-2 pb-1 font-semibold">{meal}</p>
            </WideRow>
            {rows
              .filter((r) => r.meal === meal)
              .flatMap((r) => [
                <PickRow
                  key={r.id}
                  pick={r.id}
                  parts={[r.id]}
                  label={r.name}
                  chosen={chosen === r.id && marked.size === 0}
                  marked={marked.has(r.id)}
                  expanded={r.parts ? open : undefined}
                  tabbable={r.id === rows[0]?.id}
                  columns={5}
                  onPointerDown={(e) => drag(e, r)}
                  onClick={(e) => {
                    if (!pick.click(e, r.id)) setChosen(r.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === ' ') pick.toggle(r.id);
                    else if (e.key === 'ArrowRight' && r.parts) setOpen(true);
                    else if (e.key === 'ArrowLeft' && r.parts) setOpen(false);
                    else return;
                    e.preventDefault();
                  }}
                >
                  <SwipeRow
                    onCopy={() => notifyCopied(r.name)}
                    copyLabel={`„${r.name}“ kopieren`}
                    onDelete={() => {
                      setRows((was) => was.filter((x) => x.id !== r.id));
                      notify.undo(`„${r.name}“ gelöscht`, () => setRows(rows));
                    }}
                    deleteLabel={`„${r.name}“ löschen`}
                    disabled={marked.size > 0}
                    contentClassName={cn(pickRowContent, SAMPLE_GRID)}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 pr-2 pl-4">
                      {r.parts && (
                        <FoldButton
                          label={`Zutaten von ${r.name}`}
                          open={open}
                          onFold={() => setOpen(!open)}
                        />
                      )}
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="pr-1 text-right">
                      <AmountField
                        label={`Menge, ${r.name}`}
                        value={r.grams}
                        unit="g"
                        onCommit={(grams) => {
                          setRows((was) => was.map((x) => (x.id === r.id ? { ...x, grams } : x)));
                          return Promise.resolve(true);
                        }}
                      />
                    </span>
                    <span className="px-1.5 text-right">{fmt0(per(r, r.kcal))}</span>
                    <span className="px-1.5 text-right">{fmt0(per(r, r.protein))}</span>
                  </SwipeRow>
                </PickRow>,
                ...(open
                  ? (r.parts ?? []).map((part) => (
                      <WideRow key={`${r.id} ${part}`} columns={5}>
                        <p className="py-2 pl-12 text-muted-foreground">{part}</p>
                      </WideRow>
                    ))
                  : []),
              ])}
          </tbody>
        ))}
        <AddRow
          columns={5}
          label="Mahlzeit hinzufügen"
          drop={{ label: 'Neue Mahlzeit', name: 'Abendessen' }}
          onAdd={() => notify.success('Mahlzeit hinzufügen')}
        />
        <tfoot>
          <SumRow label="Summe" strong values={[sum((r) => r.kcal), sum((r) => r.protein)]} />
          <SumRow label="Budget" values={['2.300', '160']} />
        </tfoot>
      </PickTable>
    </div>
  );
}

function PhotoDemo({ end }: { end: ISODate }) {
  const [size, setSize] = useState(100);
  const [index, setIndex] = useState(0);
  const [mark, setMark] = useState(addDays(end, -20));
  const days = [addDays(end, -40), addDays(end, -20), end];
  return (
    <>
      <Block name="FillCard" use="Eine Karte, so hoch wie das Fenster">
        <div className="h-40 overflow-hidden">
          <FillCard title="Fotos">
            <p className="px-4 text-sm">Inhalt</p>
          </FillCard>
        </div>
      </Block>
      <Block name="FileDrop, FileDropLayer" use="Fotos vom Rechner auf einen Platz ziehen">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <FileDrop multiple onFiles={(files) => notify.success(`${files.length} abgelegt`)} />
            <ActionTile icon={<IconLibrary aria-hidden />} label="Mehrere Fotos" className="w-full" />
          </div>
          <div>
            <FileDrop onFiles={() => notify.success('Foto abgelegt')} />
            <ActionTile icon={<IconLibrary aria-hidden />} label="Ein Foto" className="w-full" />
          </div>
        </div>
      </Block>
      <Block name="SizeSlider" use="Größe von Fotos">
        <SizeSlider value={size} min={40} max={300} fit={100} text={`${size} %`} onChange={setSize} />
      </Block>
      <Block name="PhotoPanes, PhotoArrows" use="Große Fotos, die nur in ihrem Platz rollen">
        <div className="flex h-60 flex-col">
          <PhotoPanes
            scale={size}
            panes={['a', 'b'].map((key) => ({
              key,
              photo: (box) => <div className="bg-muted" style={{ width: size, height: box.height - 8 }} />,
              overlay: (
                <PhotoArrows index={index} count={3} onStep={(by) => setIndex((index + by + 3) % 3)} />
              ),
            }))}
          />
        </div>
      </Block>
      <Block name="TrendStrip" use="Fototage auf dem Gewichtstrend">
        <TrendStrip
          testId="demo"
          trend={days.map((date, i) => ({ date, kg: 90 - i }))}
          days={days}
          from={days[0]!}
          to={end}
          marks={[{ key: 'a', label: 'Foto A', letter: 'A', date: mark }]}
          onPoint={(_, date) => setMark(days.find((d) => d >= date) ?? end)}
          onStep={(_, by) => setMark(days[days.indexOf(mark) + by] ?? mark)}
        />
      </Block>
    </>
  );
}

/** The building blocks of the training plan, with invented values. */
function TrainingSheetDemo() {
  const [step, setStep] = useState('a');
  const [centred, setCentred] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({
    't1:0': '20',
    't1:1': '12',
    't2:0': '102,5+Kim',
    't2:1': '8',
    't3:0': 'lila',
    't3:1': '10',
  });
  const [ticked, setTicked] = useState<Record<string, boolean>>({ t1: true });
  const dates = Array.from({ length: 14 }, (_, i) => `${String(28 - i * 2).padStart(2, '0')}.02.`);
  const text = (typed: string) => typed.trim();
  const cell = (
    key: string,
    label: string,
    value: string,
    more?: Partial<ComponentProps<typeof SheetCell>>,
  ) => (
    <SheetCell
      label={label}
      value={values[key] ?? value}
      numeric={key.endsWith(':1')}
      clean={text}
      bands={key.endsWith(':0') ? ['noir', 'lila'] : undefined}
      onCommit={(v) => setValues((old) => ({ ...old, [key]: v }))}
      {...more}
    />
  );
  const line = (id: string, mark: string, name: string, load: string, reps: string, warm?: boolean) => ({
    id,
    mark,
    warm,
    today: [
      cell(`${id}:0`, `${name}, Satz ${mark}, Last`, load, { pale: !ticked[id], done: ticked[id] }),
      cell(`${id}:1`, `${name}, Satz ${mark}, Wiederholungen`, reps, {
        pale: !ticked[id],
        done: ticked[id],
        trend: ticked[id] ? 1 : 0,
      }),
      <SheetTick
        label={`${name}, Satz ${mark} gemacht`}
        checked={!!ticked[id]}
        onChange={(on) => setTicked((old) => ({ ...old, [id]: on }))}
      />,
    ] as [ReactNode, ReactNode, ReactNode],
    past: Object.fromEntries(
      dates.map((d, i) => [
        d,
        [
          cell(`${id}:${d}:0`, `${name}, ${d}, Satz ${mark}, Last`, i === 3 ? 'x' : load, {
            was: i === 1 && mark === '1' ? '15' : undefined,
          }),
          cell(`${id}:${d}:1`, `${name}, ${d}, Satz ${mark}, Wiederholungen`, reps, {
            trend: i % 5 === 2 ? -1 : 0,
          }),
        ] as [ReactNode, ReactNode],
      ]),
    ),
  });
  const named = (name: string, note: ReactNode) => (
    <>
      <RowTitle text={name} still />
      <span className="block truncate text-xs text-muted-foreground">{note}</span>
    </>
  );
  return (
    <DashCard span={12} title="Trainingsplan">
      <Block name="DropButton" use="Knopf mit Pfeil, der eine Auswahl oder Fläche öffnet">
        <DropButton variant="outline">Verlauf</DropButton>
      </Block>
      <Block name="StepTabs" use="Ein Ablauf als Reiter mit zwei Zeilen, Marke und Pause">
        <StepTabs
          label="Ablauf"
          value={step}
          onChange={setStep}
          steps={[
            { id: 'a', title: 'A1', meta: '26.02.', sub: 'Beine', mark: 'Heute' },
            { id: 'p', pause: 'Pause' },
            { id: 'b', title: 'B1', meta: 'noch nie', sub: 'Rücken und Arme' },
          ]}
        />
      </Block>
      <Block
        name="SheetGrid, SheetCell, SheetTick, SheetDate, SheetNote, SheetValues, BandDot, InlineTarget small"
        use="Das Blatt: fest bis heute, früher rollt"
      >
        <SheetGrid
          label="Beispielblatt"
          // Wider than the column of the gallery, as on the page of the plan.
          className="left-1/2 max-h-96 w-[min(60rem,calc(100vw-var(--nav-w,0px)-4rem))] -translate-x-1/2"
          lead={[
            { title: 'Nr.', width: 40 },
            { title: 'Übung', width: 200 },
            { title: 'Ziel', width: 80 },
            { title: 'Satz', width: 40 },
          ]}
          today={{ head: 'Heute 01.03.', foot: '12 min' }}
          units={['kg', 'Wdh.']}
          days={dates.map((d) => ({
            id: d,
            head: <SheetDate was={d === dates[1] ? '27.02.' : undefined}>{d}</SheetDate>,
            menu: (
              <HeadMenu
                label={`Aktionen für ${d}`}
                items={[
                  { kind: 'edit', label: 'Ändern', onSelect: () => {} },
                  { kind: 'destructive', label: 'Löschen', onSelect: () => {} },
                ]}
              />
            ),
            foot: <SheetDate>45 min</SheetDate>,
          }))}
          foot="Dauer"
          fold={{
            title: 'Frühere Übungen',
            blocks: [
              {
                id: 'f',
                name: 'Beinpresse',
                lead: ['', named('Beinpresse', ''), ''],
                lines: [{ id: '1', mark: '1' }],
              },
            ],
          }}
          add={
            <Button variant="ghost" size="sm">
              Übung hinzufügen
            </Button>
          }
          blocks={[
            {
              id: 'x',
              name: 'Kniebeugen',
              bracket: 'top',
              lead: ['1a', named('Kniebeugen', 'tief'), '8-12'],
              lines: [line('t1', '1', 'Kniebeugen', '20', '12'), line('t2', '2', 'Kniebeugen', '40', '8')],
            },
            {
              id: 'y',
              name: 'Klimmzüge',
              joined: true,
              bracket: 'bottom',
              lead: ['1b', named('Klimmzüge', 'mit Band'), '6-10'],
              lines: [
                line('w3', 'W1', 'Klimmzüge', 'lila', '5', true),
                line('t3', '1', 'Klimmzüge', 'lila', '10'),
              ],
              past: {
                [dates[2]!]: (
                  <SheetNote label="Notiz zum Tag" items={[{ label: 'Zurücknehmen', onSelect: () => {} }]}>
                    weggelassen
                  </SheetNote>
                ),
              },
            },
            {
              id: 'z',
              name: 'Wadenheben',
              lead: ['2', named('Wadenheben', <InlineTarget small>je Seite</InlineTarget>), '12-15'],
              lines: [line('t4', '1', 'Wadenheben', '30', '15')],
              today: 'heute weggelassen',
            },
            {
              id: 'o',
              name: 'Weitere',
              lead: ['3', 'Weitere', ''],
              lines: [{ id: 'o', mark: '' }],
              past: {
                [dates[0]!]: (
                  <SheetNote label="Ausfallschritte an diesem Tag" onOpen={() => {}}>
                    Ausfallschritte
                  </SheetNote>
                ),
              },
            },
          ]}
        />
        <SheetValues
          label="Werte im Fenster"
          units={['kg', 'Wdh.']}
          lines={[
            {
              id: '1',
              mark: 'Satz 1',
              cells: [cell('v:0', 'Fenster, Last', '40'), cell('v:1', 'Fenster, Wiederholungen', '12')],
            },
          ]}
        />
        <div className="w-40">{cell('min:0', 'Dauer in Minuten', '45', { suffix: 'min' })}</div>
        <p className="mt-2 flex items-center gap-1.5 text-sm">
          <BandDot band="noir" />
          noir
        </p>
      </Block>
      <Block name='DialogContent place="center"' use="Ein Fenster mittig statt am Klick">
        <Button variant="outline" onClick={() => setCentred(true)}>
          Fenster in der Mitte
        </Button>
        <Dialog open={centred} onOpenChange={setCentred}>
          <DialogContent place="center" aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>In der Mitte</DialogTitle>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={() => setCentred(false)}>Schließen</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Block>
    </DashCard>
  );
}

function PlanSample() {
  const none = () => {};
  const menu = (name: string) => (
    <HeadMenu
      label={`Aktionen für ${name}`}
      items={[{ kind: 'edit', label: 'Umbenennen', onSelect: none }]}
    />
  );
  const ref = useRef<HTMLDivElement>(null);
  return (
    <PlanBoard ref={ref} end={null}>
      <PlanColumn
        unitId="sample"
        code="A1"
        name="Rücken"
        onRename={none}
        turn
        menu={menu('A1')}
        onContextMenu={none}
        foot={null}
      >
        <PlanRow nr="1" name="Rudern" detail="2 × 8 bis 12" />
      </PlanColumn>
      <PauseColumn turn menu={menu('Pause')} onContextMenu={none} />
    </PlanBoard>
  );
}

export function DesktopGallery() {
  const end = today();
  const start = addDays(end, -41);
  const days = dateRange(start, end);
  const values = days.map((d, i) => [d, wave(i, 2300, 320)] as const);
  const byDate = new Map(values);
  const spark = values.slice(-14).map(([, v]) => v);
  const [day, setDay] = useState(end);
  const phoneScroller = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>('a');
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('Mittagessen');
  const [window_, setWindow] = useState(false);
  // It takes the focus when it appears, so it waits for a click.
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const tools = { openSearch: () => notify.success('Suchen'), log: <Button>Eintragen</Button> };
  const tip = [{ color: 'var(--primary)', label: 'Kalorien', value: '2.300' }];

  return (
    <PeriodProvider firstDay={addDays(end, -400)} today={end}>
      <PageToolsContext value={tools}>
        <div className="grid gap-[var(--page-gap)]">
          <DashGrid>
            <DashCard span={12} title="Rahmen">
              <Block name="DesktopPage, DesktopPageTools" use="Kopfzeile, Inhalt, fester Bereich">
                <div className="h-72 overflow-auto bg-muted">
                  <DesktopPage title="Seitentitel" period>
                    <DashGrid>
                      <DashCard span={6} title="DashCard">
                        <DashBody>DashGrid, DashCard, DashBody</DashBody>
                      </DashCard>
                    </DashGrid>
                  </DesktopPage>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <DesktopPageTools />
                </div>
              </Block>
              <Block name="SideNav, SideNavGroup, SideNavItem, SideNavStatus" use="Navigation links">
                {/* The transform keeps the fixed bar inside this box. */}
                <div className="relative h-96 transform-gpu overflow-hidden bg-muted">
                  <SideNav home="/overview" narrow={false} foot={<span className="text-xs">Fuß</span>}>
                    <SideNavGroup
                      title="Tag"
                      narrow={false}
                      head={
                        <SideNavStatus
                          label="Synchronisiert"
                          icon={IconSynced}
                          busy={false}
                          warn={false}
                          narrow={false}
                          onClick={() => notify.success('Synchronisiert')}
                        />
                      }
                    >
                      <SideNavItem
                        to="/"
                        title="Tagebuch"
                        icon={IconDiary}
                        narrow={false}
                        active
                        end="12:30"
                      />
                      <SideNavItem
                        to="/progress"
                        title="Gewicht"
                        icon={IconWeight}
                        narrow={false}
                        active={false}
                      />
                    </SideNavGroup>
                  </SideNav>
                </div>
              </Block>
              <Block name="PickScreen" use="Die Suche der App zum Wählen, in einer Kachel oder einem Fenster">
                <PickScreen onKeyDown={() => {}} className="h-16">
                  <p className="p-4 text-sm">Suche der App</p>
                </PickScreen>
              </Block>
              <Block name="PlanBar" use="Gegessen, geplant und beim Ziehen dazu, gegen das Ziel">
                <PlanBar
                  label="Protein"
                  text="120 g von 170 g"
                  eaten={70}
                  planned={50}
                  preview={20}
                  goal={170}
                  color="protein"
                />
              </Block>
              <Block
                name="WeekGrid, WeekGridBand, WeekGridHead, WeekGridRow, WeekGridCell, WeekGridCard, WeekGridAmount, WeekGridAdd, WeekGridFoot"
                use="Sieben Tage mal die Mahlzeiten"
              >
                <Section aria-label="Woche" className="mb-0 overflow-clip">
                  <WeekGridExample />
                </Section>
              </Block>
              <Block name="PhoneScreen" use="Eine Seite der App in einem Fenster">
                <PhoneScreen path="/design" scroller={phoneScroller} enterSaves={false} onTyped={() => {}}>
                  <p className="text-sm">Seite der App</p>
                </PhoneScreen>
              </Block>
              <Block name="PartsCard" use="Mehrere Abschnitte in einer Kachel">
                <PartsCard title="Körper und Ziel">
                  <Section title="Größe">
                    <SectionBody>180 cm</SectionBody>
                  </Section>
                  <Section title="Zielgewicht">
                    <SectionBody>78 kg</SectionBody>
                  </Section>
                </PartsCard>
              </Block>
              <Block name="PageCard" use="Eine Seite der App fest in einer Kachel">
                <PageCardDemo />
              </Block>
              <Block name="PageTiles" use="Eine Seite der App, jeder Abschnitt eine Kachel">
                <PageTilesDemo />
              </Block>
              <Block name="CardColumns, LoneCard" use="Kacheln verschiedener Höhe">
                <div className="grid gap-[var(--page-gap)]">
                  <CardColumns
                    minWidth={200}
                    cards={{
                      names: <PartsCard title="Namen">{demoSection('Frühstück')}</PartsCard>,
                      day: <PartsCard title="Tagesbeginn">{demoSection('5 Uhr')}</PartsCard>,
                    }}
                    columns={[[['names'], ['day']], [['names', 'day']]]}
                  />
                  <LoneCard>
                    <PartsCard title="Konto">{demoSection('E-Mail')}</PartsCard>
                  </LoneCard>
                </div>
              </Block>
              <Block name="SearchNav" use="Bereiche einer Seite mit Suche">
                <SearchNavDemo />
              </Block>
              <Block
                name="PanelStack, Movable"
                use="Eine Seite über den Details, die mit allem Getippten umzieht"
              >
                <PanelDemo />
              </Block>
              <Block name="SidePlace" use="Der Platz rechts für den Editor der App">
                <div className="flex h-40 [--phone-w:19rem]">
                  <SidePlace place={null}>
                    <p className="p-4 text-sm">Editor</p>
                  </SidePlace>
                </div>
              </Block>
              <Block name="Kbd" use="Eine Taste">
                <span className="flex gap-1">
                  <Kbd>{MOD}</Kbd>
                  <Kbd>K</Kbd>
                </span>
              </Block>
            </DashCard>

            <DashCard span={12} title="Zeitraum">
              <Block name="PeriodControls, HeadDate" use="Länge, Datum, Vergleich">
                <PeriodControls />
                <div className="mt-2">
                  <HeadDate
                    kind="day"
                    label="Tag"
                    text={fmtDayDot(day)}
                    value={{ from: day, to: day }}
                    min={start}
                    max={end}
                    back={{ label: 'Tag zurück', ended: day <= start }}
                    forward={{ label: 'Tag vor', ended: day >= end }}
                    onStep={(dir) => setDay(addDays(day, dir))}
                    onChange={(from) => setDay(from)}
                  />
                </div>
              </Block>
              <Block name="DayNav, WeekNav" use="Ein Tag, eine Woche in der Kopfzeile">
                <div className="flex flex-wrap gap-3">
                  <DayNav day={day} min={start} max={end} onChange={setDay} />
                  <WeekNav day={day} min={start} max={end} onChange={setDay} />
                </div>
              </Block>
              <Block name="DateMenu" use="Der Kalender hinter dem Datum">
                <DateMenu
                  kind="range"
                  marked={[day]}
                  value={{ from: addDays(end, -6), to: end }}
                  min={start}
                  max={end}
                  onApply={() => notify.success('Zeitraum übernommen')}
                />
              </Block>
              <Block name="Popover, PopoverTrigger, PopoverContent" use="Fläche an einem Knopf, kein Menü">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline">Öffnen</Button>
                  </PopoverTrigger>
                  <PopoverContent opener={() => null}>Inhalt</PopoverContent>
                </Popover>
              </Block>
              <Block name="GrainSwitch" use="Werte je Stunde, Tag, Woche, Monat">
                <GrainSwitch />
              </Block>
            </DashCard>

            <StatTile
              label="Kalorien, Ø am Tag"
              value="2.310"
              unit="kcal"
              delta="-120 kcal"
              before="2.429"
              spark={spark}
              sparkBefore={spark.map((v) => v + 90)}
              sparkBars
              onOpen={() => notify.success('Analyse')}
              className="col-span-6"
            />
            <GoalTile
              label="Gewicht"
              now={{ value: '82,4', unit: 'kg', sub: 'Trend' }}
              rest={{ value: '4,4', unit: 'kg' }}
              change={{ label: 'Im Zeitraum', value: '-1,2', unit: 'kg' }}
              when="März 2027"
              start="90 kg"
              end="78 kg"
              done={0.63}
              onOpen={() => notify.success('Gewicht')}
              className="col-span-6"
            />

            <DashCard span={12} title="Diagramme">
              <Block name="TimeChart" use="Verläufe auf einer Zeitachse">
                <TimeChart
                  label="Verlauf"
                  from={start}
                  to={end}
                  panels={[
                    {
                      key: 'kcal',
                      title: 'Kalorien',
                      unit: 'kcal',
                      series: [
                        {
                          key: 'v',
                          label: 'Kalorien',
                          color: 'var(--primary)',
                          kind: 'bars',
                          values: byDate,
                        },
                      ],
                    },
                  ]}
                />
              </Block>
              <Block name="ColumnChart" use="Säulen je Kategorie">
                <ColumnChart
                  label="Wochentage"
                  format={fmt0}
                  columns={['Mo', 'Di', 'Mi', 'Do'].map((label, i) => ({
                    key: label,
                    label,
                    parts: [{ label: 'Kalorien', color: 'var(--primary)', value: wave(i, 2200, 300) }],
                    target: 2300,
                  }))}
                />
              </Block>
              <Block name="CalendarHeatmap, HeatScale" use="Ein Feld je Tag">
                <CalendarHeatmap
                  label="Kalorien je Tag"
                  from={start}
                  to={end}
                  value={(d) => byDate.get(d) ?? null}
                  format={fmt0}
                  color="var(--primary)"
                />
                <HeatScale color="var(--primary)" />
              </Block>
              <Block name="Sparkline" use="Kleiner Verlauf ohne Achsen">
                <Sparkline values={spark} />
              </Block>
              <Block name="RankBars" use="Rangfolge mit Balken">
                <RankBars
                  color="var(--protein)"
                  items={FOODS.map((f) => ({
                    key: f.id,
                    label: f.name,
                    value: f.protein,
                    text: `${f.protein} g`,
                  }))}
                />
              </Block>
              <Block name="DayStrip" use="Tage nebeneinander, jeder ein Knopf">
                <DayStrip
                  days={days.slice(-4).map((d) => ({
                    key: d,
                    weekday: fmtWeekdayShort(d),
                    date: fmtDayDot(d),
                    label: fmtDayDot(d),
                    lines: [
                      { key: 'a', text: 'Haferbrei' },
                      { key: 'b', text: null },
                    ],
                    value: '1.650',
                    of: '2.200',
                  }))}
                  onOpen={setDay}
                />
              </Block>
              <Block name="ChartTooltip" use="Alle Reihen an einer Stelle">
                <div className="relative h-20">
                  <ChartTooltip x={40} y={40} title="Do. 17.12." rows={tip} />
                </div>
              </Block>
              <Block name="SwatchCheck" use="Was ein Diagramm zeigt">
                <SwatchCheck label="Kalorien" color="var(--primary)" checked={shown} onChange={setShown} />
              </Block>
              <Block name="GlucoseChart" use="Blutzucker über den Tag">
                <GlucoseChart
                  label="Blutzucker am Tag"
                  curves={[{ key: 'day', label: 'Blutzucker', points: GLUCOSE, look: 'main' }]}
                  range={[3.9, 10]}
                  top={14}
                  to={1440}
                  ticks={[360, 720, 1080]}
                  formatX={(min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`}
                  meals={GLUCOSE_MEALS}
                  height={260}
                />
              </Block>
              <Block name="GlucoseStrip" use="Ein Tag in einer Liste">
                <GlucoseStrip
                  points={GLUCOSE}
                  meals={GLUCOSE_MEALS}
                  range={[3.9, 10]}
                  top={14}
                  width={600}
                  height={72}
                  ticks={[360, 720, 1080]}
                />
              </Block>
            </DashCard>

            <DashCard
              span={12}
              title="Tabelle"
              action={
                <SelectionMenu
                  count={marked.size}
                  single={selected !== null}
                  onClear={() => setMarked(new Set())}
                  items={[
                    {
                      kind: 'copy',
                      label: 'Kopieren',
                      icon: IconCopy,
                      onSelect: () => notify.success('Kopiert'),
                    },
                  ]}
                />
              }
            >
              <Block name="DataTable, SelectionMenu" use="Spalten, wählen, markieren">
                <DataTable
                  label="Lebensmittel"
                  columns={COLUMNS}
                  rows={FOODS}
                  rowKey={(f) => f.id}
                  rowLabel={(f) => f.name}
                  selected={selected}
                  onOpen={(f) => setSelected(f.id)}
                  selection={{ keys: marked, onChange: setMarked }}
                />
              </Block>
              <Block name="ListTile" use="Eine Sammlung: Suche, Filter, Plus, Tabelle, Auswahl">
                <ListExample />
              </Block>
              <Block name="CompareTable" use="Wenige Dinge nebeneinander, je Wert ein Balken">
                <CompareTable
                  columns={SAMPLE_ROWS.slice(0, 2).map((f) => ({ key: f.id, name: f.name, detail: '100 g' }))}
                  lines={[
                    {
                      key: 'protein',
                      label: 'Protein',
                      color: 'var(--protein)',
                      values: SAMPLE_ROWS.slice(0, 2).map((f) => f.protein),
                      format: (v) => fmtGrams(v, 'g'),
                    },
                  ]}
                />
              </Block>
              <Block name="Exercise3D" use="Eine Übung als bewegte 3D-Figur">
                <Exercise3D variant="mini" clip={null} entry={undefined} />
              </Block>
              <Block name="PlanBoard, PlanColumn, PauseColumn, PlanRow" use="Die Einheiten eines Plans">
                <PlanSample />
              </Block>
              <Block name="RowBox" use="Ein Platz, der seine Höhe behält">
                <RowBox rows={2} className="bg-muted">
                  Eine Zeile
                </RowBox>
              </Block>
              <Block name="PhotoStage" use="Der Platz eines Fotos in einer Kachel">
                <div className="flex h-40 flex-col bg-muted">
                  <PhotoStage rows={3}>
                    <span className="m-auto text-sm text-muted-foreground">Foto</span>
                  </PhotoStage>
                </div>
              </Block>
            </DashCard>

            <DashCard span={12} title="Kalender und Zeilen zum Ziehen">
              <Block name="CalendarRoll" use="Alle Monate oder Jahre untereinander in einer Kachel">
                <RollExample />
              </Block>
              <Block
                name="PickTable, PickRow, WideRow, AddRow, SumRow, FoldButton, AmountField, DragLayer"
                use="Tabelle mit eigenem Aufbau: wählen, markieren, wischen, ziehen, Menge am Ort"
              >
                <TableExample />
              </Block>
            </DashCard>

            <DashCard span={12} title="Namen und Einzelheiten">
              <Block name="PickList" use="Suchen mit Trefferliste, nur für „Suchen oder springen“">
                {picking ? (
                  <PickList
                    label="Treffer"
                    placeholder="Suchen"
                    query={query}
                    onQuery={setQuery}
                    empty="Nichts gefunden"
                    className="h-56"
                    items={FOODS.filter((f) => f.name.toLowerCase().includes(query.toLowerCase())).map(
                      (f) => ({ key: f.id, label: f.name, onPick: () => setPicking(false) }),
                    )}
                  />
                ) : (
                  <Button variant="outline" onClick={() => setPicking(true)}>
                    Liste zeigen
                  </Button>
                )}
              </Block>
              <Block name="NewName, FieldCheck" use="Etwas Neues mit einem Namen">
                <NewName
                  label="Neue Liste"
                  field="Name der Liste"
                  onAdd={(n) => void notify.success(`„${n}“`)}
                />
                <div className="relative mt-2 h-9">
                  <FieldCheck empty={false} onTake={() => notify.success('Übernommen')} />
                </div>
              </Block>
              <Block
                name="SteadyColumns, PickArea"
                use="Karten in festen Spalten; Zeiger und Tasten für die Zeilen darin"
              >
                <ColumnsExample />
              </Block>
              <Block name="InlineName" use="Umbenennen am Ort">
                {renaming ? (
                  <InlineName name={name} onSave={setName} onClose={() => setRenaming(false)} />
                ) : (
                  <Button variant="ghost" onClick={() => setRenaming(true)}>
                    {name}
                  </Button>
                )}
              </Block>
              <Block name="DetailPanel, DetailBlock" use="Fester Bereich oder Fenster">
                <div className="flex h-64 gap-3">
                  <DetailPanel title="Haferflocken" subtitle="100 g">
                    <DetailBlock title="Energie">370 kcal</DetailBlock>
                  </DetailPanel>
                  <Button variant="outline" onClick={() => setWindow(true)}>
                    Als Fenster
                  </Button>
                </div>
                {window_ && (
                  <DetailPanel title="Haferflocken" onClose={() => setWindow(false)}>
                    <DetailBlock title="Energie">370 kcal</DetailBlock>
                  </DetailPanel>
                )}
              </Block>
            </DashCard>
            <DashCard span={12} title="Fotos">
              <PhotoDemo end={end} />
            </DashCard>
            <TrainingSheetDemo />
          </DashGrid>
        </div>
      </PageToolsContext>
    </PeriodProvider>
  );
}
