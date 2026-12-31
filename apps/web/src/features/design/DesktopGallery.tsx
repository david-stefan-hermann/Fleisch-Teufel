import { addDays, dateRange } from '@ft/shared';
import { useRef, useState, type ReactNode } from 'react';
import { CalendarHeatmap, HeatScale } from '@/components/desktop/CalendarHeatmap';
import { ChartTooltip } from '@/components/desktop/ChartTooltip';
import { ColumnChart } from '@/components/desktop/ColumnChart';
import { DashBody, DashCard, DashGrid } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { DateMenu } from '@/components/desktop/DateMenu';
import { DayNav, WeekNav } from '@/components/desktop/DayNav';
import { DesktopPage, DesktopPageTools } from '@/components/desktop/DesktopPage';
import { DetailBlock, DetailPanel } from '@/components/desktop/DetailPanel';
import { FieldCheck } from '@/components/desktop/FieldCheck';
import { GoalTile } from '@/components/desktop/GoalTile';
import { GrainSwitch } from '@/components/desktop/GrainSwitch';
import { HeadDate } from '@/components/desktop/HeadDate';
import { InlineName } from '@/components/desktop/InlineName';
import { Kbd, MOD } from '@/components/desktop/Kbd';
import { NewName } from '@/components/desktop/NewName';
import { PageToolsContext } from '@/components/desktop/pageTools';
import { PhoneScreen } from '@/components/desktop/PhoneScreen';
import { PeriodControls } from '@/components/desktop/PeriodControls';
import { PeriodProvider } from '@/components/desktop/period';
import { PhotoStage } from '@/components/desktop/PhotoStage';
import { PickList } from '@/components/desktop/PickList';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/desktop/Popover';
import { RankBars } from '@/components/desktop/RankBars';
import { RowBox } from '@/components/desktop/RowBox';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { SideNav, SideNavGroup, SideNavItem, SideNavStatus } from '@/components/desktop/SideNav';
import { Sparkline } from '@/components/desktop/Sparkline';
import { StatTile } from '@/components/desktop/StatTile';
import { SwatchCheck } from '@/components/desktop/SwatchCheck';
import { TimeChart } from '@/components/desktop/TimeChart';
import { IconCopy, IconDiary, IconSynced, IconWeight } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { today } from '@/lib/day';
import { fmt0, fmtDayDot } from '@/lib/format';
import { notify } from '@/lib/notify';

/**
 * The desktop building blocks of the gallery, with invented figures. Its own chunk: `DesignPage` loads it on a computer
 * with a wide window only, so a phone never does.
 */

/** A fixed pattern, so the gallery looks the same every time. */
const wave = (i: number, base: number, swing: number) => Math.round(base + swing * Math.sin(i * 1.3));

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
                  <DesktopPage title="Designsystem" period>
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
                      <SideNavItem to="/" title="Tagebuch" icon={IconDiary} narrow={false} active />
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
              <Block name="PhoneScreen" use="Eine Seite der App in einem Fenster">
                <PhoneScreen path="/design" scroller={phoneScroller} enterSaves={false} onTyped={() => {}}>
                  <p className="text-sm">Seite der App</p>
                </PhoneScreen>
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
              <Block name="ChartTooltip" use="Alle Reihen an einer Stelle">
                <div className="relative h-20">
                  <ChartTooltip x={40} y={40} title="Do. 17.12." rows={tip} />
                </div>
              </Block>
              <Block name="SwatchCheck" use="Was ein Diagramm zeigt">
                <SwatchCheck label="Kalorien" color="var(--primary)" checked={shown} onChange={setShown} />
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
          </DashGrid>
        </div>
      </PageToolsContext>
    </PeriodProvider>
  );
}
