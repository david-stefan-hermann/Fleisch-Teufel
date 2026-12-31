import { N } from '@ft/shared';
import { useState } from 'react';
import { DashBody, DashCard, DashGrid } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { usePeriod } from '@/components/desktop/period';
import { Sparkline } from '@/components/desktop/Sparkline';
import { AVG_DAY, versusPrev } from '@/components/desktop/words';
import { Footnote } from '@/components/Footnote';
import { IconDownload } from '@/components/icons';
import { TargetBar } from '@/components/MacroBars';
import { RangeSwitch } from '@/components/RangeSwitch';
import { SearchField } from '@/components/SearchField';
import { Button } from '@/components/ui/button';
import { fmt0, fmtDayMonth, NO_VALUE } from '@/lib/format';
import { DeskGate, useDesk } from '../data/deskData';
import { useShell } from '../frame/shellContext';
import { smooth7 } from '../shared/measures';
import {
  basisDays,
  fmtNutrient,
  knownShare,
  nutrientRows,
  NUTRIENTS,
  OTHER_NUTRIENTS,
  stateOf,
  targetWord,
  type NutrientDef,
  type NutrientRow,
} from '../shared/nutrients';
import { NutrientDetail } from './NutrientDetail';

const SHOW = [
  { value: 'all', label: 'Alle' },
  { value: 'low', label: 'Zu wenig' },
  { value: 'high', label: 'Zu viel' },
  { value: 'ok', label: 'Im Ziel' },
] as const;
type Show = (typeof SHOW)[number]['value'];
const MICRO_CODES = NUTRIENTS.filter((d) => d.source === 'ref').map((d) => d.code);

export function NutrientsPage() {
  return (
    <DeskGate
      fallback={
        <DesktopPage title="Nährstoffe" period>
          {null}
        </DesktopPage>
      }
    >
      <Nutrients />
    </DeskGate>
  );
}

/**
 * Every nutrient against its target; the fixed area on the right says for the chosen one where it comes from and how it
 * develops. "Export" opens the phone's "Berichte" (figures of the period and the CSV files) in a window.
 */
function Nutrients() {
  const desk = useDesk();
  const { openPhone } = useShell();
  const { from, to, days, prev, compare } = usePeriod();
  const [code, setCode] = useState<string>(N.kcal);
  const [show, setShow] = useState<Show>('all');
  const [query, setQuery] = useState('');
  const [others, setOthers] = useState(false);

  const { list: counted, whole } = basisDays(desk, from, to);
  const main = nutrientRows(desk, from, to, prev);
  // The further components of the catalog that the foods of the period say anything about.
  const further = OTHER_NUTRIENTS.filter((d) =>
    counted.some((r) => desk.entriesOf(r.date).some((e) => e.nutrients[d.code] !== undefined)),
  );
  const all = others ? [...main, ...nutrientRows(desk, from, to, prev, further)] : main;
  const needle = query.trim().toLowerCase();
  const shown = all.filter(
    (r) =>
      (show === 'all' || stateOf(desk, r) === show) && (!needle || r.d.label.toLowerCase().includes(needle)),
  );
  const chosen = all.find((r) => r.d.code === code) ?? main[0]!;

  const amount = (r: NutrientRow) => (r.days && r.known !== 0 ? fmtNutrient(r.mean) : NO_VALUE);
  const spark = (d: NutrientDef) => {
    const of = (r: (typeof counted)[number]) =>
      (whole ? desk.isComplete(r) : r.logged) && (d.source !== 'ref' || knownShare(desk, [r], [d.code]) > 0)
        ? desk.nutrientOf(r, d.code)
        : null;
    return days > 45 ? desk.rowsIn(from, to).map(of) : [...smooth7(desk, from, to, of).values()];
  };
  const columns: TableColumn<NutrientRow>[] = [
    {
      key: 'name',
      label: 'Nährstoff',
      width: '11.5rem',
      cell: (r) => <span title={r.d.label}>{r.d.label}</span>,
      sort: (r) => r.d.label,
    },
    {
      key: 'mean',
      label: from === to ? 'Gegessen' : AVG_DAY,
      width: '7.5rem',
      align: 'right',
      cell: (r) => (
        <>
          <span className="font-medium">{amount(r)}</span>{' '}
          <span className="inline-block w-7 text-left text-xs text-muted-foreground">{r.d.unit}</span>
        </>
      ),
    },
    {
      key: 'target',
      label: 'Ziel',
      width: '7rem',
      align: 'right',
      cell: (r) => (
        <span className="text-muted-foreground">
          {r.target === null
            ? NO_VALUE
            : `${r.d.kind === 'goal' ? '' : `${targetWord[r.d.kind]} `}${fmtNutrient(r.target)}`}
        </span>
      ),
    },
    {
      key: 'share',
      label: 'Anteil am Ziel',
      hideBelow: compare ? 'xl' : undefined,
      sort: (r) => r.share,
      cell: (r) =>
        r.share === null || !r.days ? (
          <span className="text-muted-foreground">{NO_VALUE}</span>
        ) : (
          <span className="flex items-center gap-3">
            <TargetBar
              className="min-w-0 flex-1"
              label={r.d.label}
              value={r.mean}
              target={r.target!}
              color={r.d.bar}
              variant="min"
            />
            <span className="w-12 shrink-0 text-right">{fmt0(r.share * 100)}&nbsp;%</span>
          </span>
        ),
    },
    {
      key: 'known',
      label: 'Angaben',
      width: '5.5rem',
      align: 'right',
      hideBelow: 'xl',
      sort: (r) => r.known,
      cell: (r) =>
        r.known === null || !r.days ? null : (
          <span className="text-muted-foreground">{fmt0(r.known * 100)}&nbsp;%</span>
        ),
    },
    {
      key: 'met',
      label: 'Tage im Ziel',
      width: '6.75rem',
      align: 'right',
      hideBelow: 'xl',
      sort: (r) => r.met,
      cell: (r) =>
        r.met === null ? (
          NO_VALUE
        ) : (
          <>
            {fmt0(r.met)} <span className="text-xs text-muted-foreground">von {fmt0(r.judged)}</span>
          </>
        ),
    },
    {
      key: 'before',
      // "Vergleichen" puts the value before beside the difference; the column is always wide enough for it.
      label: compare ? 'Davor' : 'Verändert',
      width: '8.5rem',
      align: 'right',
      hideBelow: compare ? undefined : 'xl',
      sort: (r) => (r.before && r.known !== 0 ? r.mean / r.before - 1 : null),
      cell: (r) => {
        if (!r.before || r.known === 0) return NO_VALUE;
        const p = Math.round((r.mean / r.before - 1) * 100);
        return (
          <>
            {compare && <span className="font-medium">{fmtNutrient(r.before)}</span>}
            <span className="inline-block w-13 text-muted-foreground">
              {p > 0 && '+'}
              {fmt0(p)}&nbsp;%
            </span>
          </>
        );
      },
    },
    {
      key: 'spark',
      label: 'Verlauf',
      width: '8rem',
      hideBelow: '2xl',
      cell: (r) => <Sparkline values={spark(r.d)} color={r.d.color} height={24} />,
    },
  ];

  return (
    <DesktopPage
      title="Nährstoffe"
      period
      panelStays
      panel={<NutrientDetail key={chosen.d.code} row={chosen} />}
      actions={
        <Button variant="outline" onClick={() => openPhone({ to: '/reports' })}>
          <IconDownload aria-hidden />
          Export
        </Button>
      }
    >
      <DashGrid>
        <DashCard
          span={12}
          title="Gegen das Ziel"
          subtitle={
            days === 1
              ? `${fmtDayMonth(to)}${to === desk.today ? ', bis jetzt' : ''}`
              : whole
                ? `${AVG_DAY}, aus ${fmt0(counted.length)} vollständigen von ${fmt0(days)} Tagen`
                : `${AVG_DAY}, aus ${fmt0(counted.length)} ${counted.length === 1 ? 'Tag' : 'Tagen'} mit Einträgen, kein vollständiger Tag`
          }
        >
          <DashBody className="flex flex-wrap items-center justify-between gap-3 pt-0">
            <SearchField
              label="Nährstoff suchen"
              value={query}
              onChange={setQuery}
              placeholder="Nährstoff suchen"
              className="w-64"
            />
            <RangeSwitch
              label="Anzeigen"
              options={SHOW.map((o) =>
                o.value === 'all'
                  ? o
                  : {
                      ...o,
                      label: `${o.label} (${fmt0(all.filter((r) => stateOf(desk, r) === o.value).length)})`,
                    },
              )}
              value={show}
              onChange={setShow}
              className="w-auto shrink-0 [&>button]:min-w-28 [&>button]:flex-auto"
            />
          </DashBody>
          <DataTable
            label="Nährstoffe"
            columns={columns}
            rows={shown}
            rowKey={(r) => r.d.code}
            rowLabel={(r) => r.d.label}
            group={(r) => r.d.group}
            selected={chosen.d.code}
            onOpen={(r) => setCode(r.d.code)}
            empty="Nichts gefunden"
          />
          <DashBody className="gap-1 pt-3">
            {further.length > 0 && (
              <Button variant="ghost" className="justify-self-start" onClick={() => setOthers(!others)}>
                {others ? 'Weniger Nährstoffe' : `Alle ${fmt0(main.length + further.length)} Nährstoffe`}
              </Button>
            )}
            <Footnote>
              {counted.length ? `${fmt0(knownShare(desk, counted, MICRO_CODES) * 100)}\u00a0%` : NO_VALUE} der
              gegessenen kcal mit Angaben zu Vitaminen und Mineralstoffen
            </Footnote>
            {/* "Vergleichen" says it in the head, without data before there is nothing to say; the place stays. */}
            <div className={prev && !compare ? 'max-xl:hidden' : 'invisible max-xl:hidden'}>
              <Footnote>Verändert {versusPrev(days)}</Footnote>
            </div>
          </DashBody>
        </DashCard>
      </DashGrid>
    </DesktopPage>
  );
}
