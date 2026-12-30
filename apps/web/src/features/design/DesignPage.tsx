import { UsageMeta, UsageSubtitle } from '@/components/UsageSubtitle';
import {
  dateRange,
  N,
  parseISODate,
  planFromPreset,
  stripMark,
  targetsForDate,
  WEEKDAYS_SHORT_DE,
  weekdayIndex,
  type MacroPlan,
  type StripMark,
} from '@ft/shared';
import { Fragment, useId, useRef, useState, type ReactNode } from 'react';
import { ActionTile } from '@/components/ActionTile';
import { AmountEditor, type Amount } from '@/components/AmountEditor';
import { CameraControls, CameraUnavailable } from '@/components/CameraControls';
import { IngredientCard } from '@/components/IngredientCard';
import { PhotoBadge } from '@/components/PhotoBadge';
import { RowIcon } from '@/components/RowIcon';
import { Callout } from '@/components/Callout';
import { ActionChips, ChoiceChips } from '@/components/ChoiceChips';
import { ChoiceList } from '@/components/ChoiceList';
import { ChoiceTiles } from '@/components/ChoiceTiles';
import { ComputedValueField } from '@/components/ComputedValueField';
import { CheckItemRow } from '@/components/CheckItemRow';
import { EntryComposer } from '@/components/EntryComposer';
import { SelectionActions } from '@/components/SelectionActions';
import { SelectionClose } from '@/components/SelectionClose';
import { CardActions } from '@/components/CardActions';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Banner, BannerPlace } from '@/components/Banner';
import { ChartButton, ChartMark, ChartSlider } from '@/components/ChartControls';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { HintField } from '@/components/HintField';
import { MarqueeText } from '@/components/MarqueeText';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { PageSkeleton } from '@/components/PageSkeleton';
import { UndoButton } from '@/components/UndoButton';
import { SwipeRow, type SwipePin } from '@/components/SwipeRow';
import { PinMark } from '@/components/PinMark';
import { RowTitle } from '@/components/RowTitle';
import { RecordPhoto, type PendingPhoto } from '@/components/RecordPhoto';
import { DraftPhoto, type DraftPhotoBytes, type DraftPhotoState } from '@/components/DraftPhoto';
import { SavedPicture } from '@/components/SavedPicture';
import { GroupPart, GroupRow, GroupRowBody } from '@/components/GroupRow';
import { MealGroupIcon, NutrientSummary } from '@/features/diary/MealCard';
import { TapeMeasure } from '@/components/TapeMeasure';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { AccessSetup, type AccessStatus } from '@/components/AccessSetup';
import { CopyField } from '@/components/CopyField';
import { Field, TextAreaField, TextField } from '@/components/Field';
import { NameDialog, NameField } from '@/components/NameDialog';
import { ReanalyzeDialog } from '@/components/ReanalyzeDialog';
import { GlucoseValue } from '@/components/GlucoseValue';
import { HeadName } from '@/components/HeadName';
import { HeadMenu } from '@/components/HeadMenu';
import { NameTitle } from '@/components/NameTitle';
import { Stepper } from '@/components/Stepper';
import { DateField, TimeField, TimeTrigger } from '@/components/DateField';
import { DurationField } from '@/components/DurationField';
import { EditableNameList } from '@/components/EditableNameList';
import { FileInput } from '@/components/FileInput';
import { Footnote } from '@/components/Footnote';
import * as icons from '@/components/icons';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { MacroBars, TargetBar } from '@/components/MacroBars';
import { MealPhoto, PhotoCount } from '@/components/MealPhoto';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { NumberField } from '@/components/NumberField';
import {
  EmptyState,
  ListHeading,
  Page,
  PageMeta,
  Section,
  SectionBody,
  SectionTextAction,
} from '@/components/Page';
import { AnalyzingOverlay } from '@/components/AnalyzingOverlay';
import { AssistantTab } from '@/components/AssistantTab';
import { BrandHeader } from '@/components/BrandHeader';
import { FORECAST_BAND_ALPHA, FORECAST_COLOR, TREND_COLOR } from '@/lib/weightChart';
import { Chart, xOf, type ChartSeries } from '@/components/Chart';
import { ChartFrame } from '@/components/ChartFrame';
import { EmptyPlace } from '@/components/EmptyPlace';
import { ChartLegend } from '@/components/ChartLegend';
import { MonthGrid, MonthWeekdays } from '@/components/MonthGrid';
import { PeriodNav, RangeSwitch } from '@/components/RangeSwitch';
import { Scrubber } from '@/components/Scrubber';
import { PhotoTile } from '@/components/PhotoTile';
import { ErrorPage } from '@/components/NotFoundPage';
import { InlineCode, StepList } from '@/components/StepList';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/Spinner';
import { Link } from '@tanstack/react-router';
import { PhotoButton } from '@/components/PhotoButton';
import { PhotoCompare } from '@/components/PhotoCompare';
import { PhotoStrip } from '@/components/PhotoStrip';
import { PhotoThumbs, PhotoThumbsToggle } from '@/components/PhotoThumbs';
import { PhotoViewer, PhotoViewerOverlay } from '@/components/PhotoViewer';
import {
  SortableDndContext,
  SortableHead,
  SortableList,
  SortableRow,
  SortableRows,
} from '@/components/Sortable';
import { sectionsAfter, type SortSection } from '@/components/sortOrder';
import { RecordTitle } from '@/components/RecordTitle';
import { SearchScopeTabs } from '@/components/SearchScopeTabs';
import { SearchField } from '@/components/SearchField';
import { ShutterButton } from '@/components/ShutterButton';
import { Stat, StatGrid } from '@/components/StatGrid';
import { SavedSection } from '@/components/SavedSection';
import { SuggestionRow, SuggestionTile } from '@/components/SuggestionTile';
import {
  DashedAddButton,
  DisclosureRow,
  FooterRow,
  InlineTarget,
  liftedRowClass,
  RowArrow,
  RowButton,
  SectionToggle,
  SwitchRow,
  TextLink,
} from '@/components/tappable';
import { TeufelIcon } from '@/components/TeufelIcon';
import { CalorieRing } from '@/components/CalorieRing';
import { useAddSheet } from '@/components/AddSheet';
import { FullscreenOverlay } from '@/components/FullscreenOverlay';
import { SyncIndicator } from '@/components/SyncIndicator';
import { TabBar } from '@/components/TabBar';
import { UsernameHint } from '@/components/UsernameHint';
import { DayNote } from '@/components/DayNote';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { MealNameItems } from '@/components/MealNameItems';
import { NutrientEditor } from '@/components/NutrientEditor';
import { NutrientsDisclosure } from '@/components/NutrientsDisclosure';
import { TorchButton } from '@/components/BarcodeScanner';
import { TrainingRow } from '@/features/exercise/TrainingRow';
import { initFromFood, resetKcal, setField } from '@/features/foods/customFoodForm';
import { TotalAmount } from '@/components/TotalAmount';
import { WeekdayPicker } from '@/components/WeekdayPicker';
import { StripDay, stripDayClass } from '@/components/StripDay';
import { YearGrid } from '@/components/YearGrid';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ChoiceRows';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { basePortion } from '@/lib/amounts';
import { fmt0, fmtDayLong, fmtMinutesAgo } from '@/lib/format';
import {
  AVERNUS_ICON_NAMES,
  PATTERN_ICON_NAMES,
  TEUFEL_ICON_NAMES,
  type TeufelIconName,
} from '@/lib/teufelIcons';
import { setThemePref, useAppearance, type ThemePref, type WeekMarksPref } from '@/lib/appearance';
import { usePictures } from './pictures';
import type { UndoEntry } from '@/lib/undoHistory';
import { notify, notifyCopied } from '@/lib/notify';

/**
 * The design gallery (`/design`, not linked anywhere): the component library as it is decided
 * (`docs/plans/2026-12-designsystem-bestandsaufnahme.md`), every piece rendered from the real
 * component, named the way the lookup table of `docs/design-system.md` names it. A new component gets
 * its example here in the change that adds it.
 */

const {
  IconAdd,
  IconClipboardClear,
  IconDelete,
  IconBolus,
  IconCamera,
  IconCheck,
  IconPinned,
  IconFile,
  IconFood,
  IconForward,
  IconHistory,
  IconLabel,
  IconLibrary,
  IconMore,
  IconOnline,
  IconRefresh,
  IconRemove,
  IconSaveForReuse,
  IconSaved,
  IconSelect,
  IconShare,
  IconSteps,
  IconTraining,
  IconUngroup,
  IconWeight,
} = icons;

/** Stands in for a photo (`SavedPicture src`): the gallery has none of its own. */
const DEMO_PHOTO = '/pwa-192x192.png';
const DEMO_KG = (v: number) => `${v.toLocaleString('de-DE')} kg`;
/** A small uPlot chart for the gallery (module scope: the same data on every render). */
const DEMO_CHART = {
  xRange: ['2026-12-01', '2026-12-07'] as [string, string],
  data: [
    ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map(
      xOf,
    ),
    [82.4, 82.1, 82.3, 81.9, 81.7, 81.8, 81.4],
    [82.4, 82.3, 82.3, 82.2, 82.0, 81.9, 81.8],
  ] as [number[], ...number[][]],
  series: [
    { label: 'Gewicht', color: '--muted-foreground', kind: 'points', format: DEMO_KG },
    { label: 'Trend', color: TREND_COLOR, kind: 'line', width: 2.5, format: DEMO_KG },
  ] satisfies ChartSeries[],
};

/** One piece of the library: its name in code, what it is for, the thing itself. */
/** A description near the limit of `MAX_HINT_LENGTH`, so the gallery shows the count under `HintField`. */
const LONG_HINT = 'Nudeln mit Tomatensoße, Parmesan und Basilikum, dazu ein kleiner Salat. '
  .repeat(12)
  .trim();

/** Invented marks of three weeks for the calendar pieces: in the target, under it, over in three steps, training, both, nothing. */
const CALENDAR_MARKS = new Map<string, StripMark>(
  dateRange('2026-11-30', '2026-12-24').flatMap((d, i) => {
    if (i % 9 === 8 || d === '2026-12-23') return [];
    const food = i % 9 !== 5;
    const training = i % 3 === 0 || !food;
    const budgetKcal = 2200 + (training ? 300 : 0);
    const eatenKcal = food ? Math.round(budgetKcal * [0.97, 0.82, 1.06, 0.9, 1.2, 0, 0.99, 1.45][i % 9]!) : 0;
    return [
      [
        d,
        stripMark({
          food,
          training,
          eatenKcal,
          budgetKcal,
          trainingKcal: training ? 300 : 0,
          complete: true,
          hasGoal: true,
        }),
      ],
    ] as [string, StripMark][];
  }),
);
const CALENDAR_YEAR = new Map(
  ['2026-11', '2026-12'].map((m) => [m, new Map([...CALENDAR_MARKS].filter(([d]) => d.startsWith(m)))]),
);
const CALENDAR_WEEK = dateRange('2026-12-10', '2026-12-13').map((d) => ({
  date: d,
  weekday: WEEKDAYS_SHORT_DE[weekdayIndex(d)]!,
  mark: CALENDAR_MARKS.get(d),
}));

function Piece({ name, use, children }: { name: string; use: string; children: ReactNode }) {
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

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mt-6 mb-2 px-1 text-lg font-semibold first:mt-0">{children}</h2>;
}

const SURFACES = [
  'background',
  'card',
  'muted',
  'secondary',
  'accent',
  'border',
  'input',
  'input-fill',
  'foreground',
  'muted-foreground',
  'primary',
  'destructive',
] as const;
const MEANINGS = [
  'good',
  'warn',
  'over',
  'over-2',
  'over-good',
  'protein',
  'carbs',
  'fat',
  'exercise',
  'bolus',
  'forecast',
  'bar-neutral',
] as const;
const PHOTO = [
  'photo-bg',
  'photo-surface',
  'photo-surface-2',
  'on-photo',
  'on-photo-muted',
  'on-photo-destructive',
  'scrim',
] as const;

/** Name, use, classes of the sample, and whether the sample is a figure. */
const TEXT_SIZES = [
  [
    'text-stat-xl',
    '36 px · die Zahl, um die es in einem Dialog geht',
    'text-stat-xl font-bold tabular',
    true,
  ],
  ['text-stat-lg', '30 px · die eine große Zahl einer Seite', 'text-stat-lg font-bold tabular', true],
  ['text-stat-md', '24 px · berechnete Zahl in einem Kasten', 'text-stat-md font-bold tabular', true],
  ['text-stat', '20 px · Zahl in einer Reihe von Zahlen', 'text-stat font-bold tabular', true],
  ['text-title', '20 px · ein Name als Überschrift im Inhalt', 'text-title font-semibold', false],
  ['text-lg', '18 px · Seitentitel', 'text-lg font-semibold', false],
  [
    'text-base',
    '16 px · Zeilen, Eingaben, Kartentitel, Uhrzeit einer Mahlzeit',
    'text-base font-medium',
    false,
  ],
  ['text-sm', '14 px · Hilfstext, Textlink, Erklärung einer Option', 'text-sm text-muted-foreground', false],
  ['text-caption', '13 px · Zahl in einer kleinen Marke', 'text-caption font-medium', false],
  ['text-xs', '12 px · Unterzeile', 'text-xs text-muted-foreground', false],
  ['text-micro', '11 px · kleinste Beschriftung', 'text-micro text-muted-foreground', false],
] as const;

const RADII = [
  ['rounded-md', '12 px · Bedienelement'],
  ['rounded-lg', '16 px · Fläche'],
  ['rounded-full', 'Chip, Pille'],
] as const;

const ACTIVITIES = [
  { value: 'low', title: 'Wenig aktiv', hint: 'Bürojob, kaum Wege zu Fuß' },
  { value: 'mid', title: 'Etwas aktiv', hint: 'Viel im Stehen oder täglich längere Wege' },
  { value: 'high', title: 'Sehr aktiv', hint: 'Körperliche Arbeit' },
] as const;

const THEMES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
] as const satisfies readonly { value: ThemePref; label: string }[];

const SEXES = [
  { value: 'male', label: 'Männlich' },
  { value: 'female', label: 'Weiblich' },
] as const;

const FILTERS = ['Frontal', 'Seite', 'Rücken'].map((f) => ({ value: f, label: f }));

type Scope = 'frequent' | 'recent' | 'mine';
const SCOPES = [
  { id: 'frequent', label: 'Häufig' },
  { id: 'recent', label: 'Kürzlich' },
  { id: 'mine', label: 'Eigene' },
] as const satisfies readonly { id: Scope; label: string }[];

const MEALS_OF_DAY = [
  { id: 'm1', name: 'Frühstück', time: '08:00' },
  { id: 'm2', name: 'Mittagessen', time: '12:30' },
];
const FOODS = [
  'Haferflocken, Vollkorn (Kölln) · 372 kcal/100 g · 12× eingetragen',
  'Haferflocken, zart · 368 kcal/100 g',
];

/** Targets without goals (the fallback day) and one portion, for `NutrientBreakdown`. */
const DEMO_TARGETS = targetsForDate([], '2026-12-18');
const DEMO_NUTRIENTS = {
  [N.kcal]: 420,
  [N.protein]: 32,
  [N.carbs]: 48,
  [N.fat]: 11,
  [N.fiber]: 7,
  [N.sugar]: 18,
  [N.satFat]: 4,
  [N.salt]: 0.4,
};

const GRAMS = basePortion('g');
const PORTIONS = [GRAMS, { label: 'Stück (120 g)', grams: 120 }, { label: 'EL (15 g)', grams: 15 }];

/** The drawings of the corporate design: in the pattern, the others, the motifs kept for Avernus. */
const DRAWING_GROUPS: [string, readonly TeufelIconName[]][] = [
  ['Im Muster', PATTERN_ICON_NAMES],
  [
    'Weitere',
    TEUFEL_ICON_NAMES.filter(
      (n) =>
        !(PATTERN_ICON_NAMES as readonly string[]).includes(n) &&
        !(AVERNUS_ICON_NAMES as readonly string[]).includes(n),
    ),
  ],
  ['Avernus-Motive', AVERNUS_ICON_NAMES],
];

function Swatches({ tokens }: { tokens: readonly string[] }) {
  return (
    <div className="grid grid-cols-3 gap-2 px-4 pb-4">
      {tokens.map((t) => (
        <div key={t} className="min-w-0">
          {/* An SVG fill reads the token itself, like the charts (no inline style). */}
          <svg className="block h-10 w-full rounded-md border" aria-hidden>
            <rect width="100%" height="100%" fill={`var(--${t})`} />
          </svg>
          <div className="mt-1 truncate text-micro text-muted-foreground">{t}</div>
        </div>
      ))}
    </div>
  );
}

/** A list whose entries are ticked off, its group heads and its field; whole at work on `/design/composer`. */
function EntryListPieces() {
  const [done, setDone] = useState<readonly string[]>(['Bananen']);
  const [value, setValue] = useState('');
  const [changed, setChanged] = useState('Eiklar');
  const [photos, setPhotos] = useState(['a', 'b']);
  const add = () => setPhotos((all) => [...all, `${all.length}${all.at(-1) ?? ''}`]);
  const row = (text: string, editing = false) => (
    <CheckItemRow
      key={text}
      text={text}
      done={done.includes(text)}
      onDone={(on) => setDone((all) => (on ? [...all, text] : all.filter((t) => t !== text)))}
      onEdit={() => setChanged(text)}
      editing={editing}
      onDelete={() => notify.undo(`„${text}“ gelöscht`, () => {})}
    />
  );
  return (
    <Section title="Liste zum Abhaken">
      <Piece
        name='HeadName, ItemList lines="all", CheckItemRow, SectionToggle onPage, EditButton'
        use="Einträge auf dem Seitengrund: der Name im Seitenkopf benennt um, Kreis hakt ab, der Stift ändert, „editing“ markiert; Gruppenkopf auf Rot klappt, ⋯ für sich, „plain“ ohne Rot"
      >
        <div className="mb-3 text-lg font-semibold">
          <HeadName
            name="Wocheneinkauf"
            editing={changed === 'Wocheneinkauf'}
            onRename={() => setChanged('Wocheneinkauf')}
          />
        </div>
        <ItemList onPage lines="all" label="Beispiel Abhaken">
          {row('Hähnchenbrust, die große Packung, wenn sie im Angebot ist')}
          {row('Bananen')}
        </ItemList>
        <Collapsible defaultOpen>
          <SectionToggle
            onPage
            count={2}
            editing={changed === 'Kühlregal'}
            action={
              <HeadMenu
                label="Aktionen für Kühlregal"
                items={[
                  {
                    kind: 'edit',
                    label: 'Umbenennen',
                    toField: true,
                    onSelect: () => setChanged('Kühlregal'),
                  },
                  {
                    kind: 'arrange',
                    label: 'Gruppe auflösen',
                    icon: IconUngroup,
                    onSelect: () => notify.undo('Gruppe aufgelöst', () => {}),
                  },
                ]}
              />
            }
          >
            Kühlregal
          </SectionToggle>
          <CollapsibleContent>
            <ItemList onPage lines="all" label="Beispiel Kühlregal">
              {row('Eiklar', changed === 'Eiklar')}
              {row('Magerquark')}
            </ItemList>
          </CollapsibleContent>
        </Collapsible>
        <Collapsible>
          <SectionToggle onPage plain count={3}>
            Erledigt
          </SectionToggle>
        </Collapsible>
      </Piece>
      <Piece
        name='EntryComposer, PhotoStrip tone="composer"'
        use="das Feld im Fuß einer Seite mit followKeyboard: jede Zeile ein Eintrag, nur der Pfeil sendet (ein Name auch mit der Eingabetaste), Wartendes über dem Text; beim Ändern wird das Plus zum X"
      >
        <div className="grid gap-4">
          <EntryComposer
            label="Neuer Eintrag"
            placeholder="Neuer Eintrag"
            submitLabel="Eintrag anlegen"
            value={value}
            onChange={setValue}
            onSubmit={() => {
              setValue('');
              setPhotos([]);
            }}
            canSubmit={value.trim() !== '' || photos.length > 0}
            // The last one is still being read, like a picture just picked from the phone.
            photos={[
              ...photos.map((key) => ({ key, blob: null })),
              ...(photos.length > 0 ? [{ key: 'reading', loading: true }] : []),
            ]}
            onRemovePhoto={(key) => setPhotos((all) => all.filter((k) => k !== key))}
            menu={[
              { label: 'Fotos', icon: IconLibrary, onSelect: add },
              { label: 'Kamera', icon: IconCamera, onSelect: add },
              { label: 'Dateien', icon: IconFile, onSelect: add },
            ]}
          />
          <EntryComposer
            label="Eintrag ändern"
            placeholder="Eintrag ändern"
            submitLabel="Speichern"
            value={changed}
            onChange={setChanged}
            onSubmit={() => notify.success('Gespeichert')}
            canSubmit={changed.trim() !== ''}
            onCancel={() => setChanged('')}
          />
          <TextLink asChild>
            <Link to="/design/composer">Seite mit dem Feld öffnen</Link>
          </TextLink>
        </div>
      </Piece>
    </Section>
  );
}

const TAKEN_BACK: UndoEntry = {
  label: '„Milch“ gelöscht',
  undo: async () => void notify.success('Rückgängig gemacht'),
};

const SORT_SECTIONS: SortSection[] = [
  { head: null, rows: ['Kaffee', 'Küchenrolle'] },
  { head: 'Obst', rows: ['Äpfel', 'Trauben'] },
];

/** Dragging: one list in the order of its keys, and a list with a group whose entries have photos. */
function SortPieces() {
  const [keys, setKeys] = useState(['Aufwärmen', 'Kniebeuge', 'Ausfallschritt']);
  const [sections, setSections] = useState(SORT_SECTIONS);
  const [open, setOpen] = useState(true);
  const [unfolded, setUnfolded] = useState(true);
  const [photos, setPhotos] = useState<Record<string, string[]>>({ Kaffee: ['p1', 'p2', 'p3'] });
  const [big, setBig] = useState<string | null>(null);
  const [shown, setShown] = useState(0);
  const picture = usePictures();
  const strip = (photos.Kaffee ?? []).map(picture);
  return (
    <Section title="Ziehen und Fotos">
      <Piece
        name="SortableRows, SortableRow, SortableDndContext"
        use="Zeilen einer Liste, durch Halten und Ziehen geordnet (Tagebuch, Trainings)"
      >
        <SortableDndContext>
          <ul role="list" aria-label="Beispiel Reihenfolge" className="-mx-4 divide-y divide-border/70">
            <SortableRows
              keys={keys}
              reorder={(next) => {
                setKeys(next);
                return Promise.resolve(keys);
              }}
            >
              {keys.map((key) => (
                <SortableRow key={key} id={key} data={{ name: key }}>
                  <div className="px-4 py-3">{key}</div>
                </SortableRow>
              ))}
            </SortableRows>
          </ul>
        </SortableDndContext>
      </Piece>
      <Piece
        name="SortableList, SortableHead, PhotoThumbsToggle, PhotoThumbs, PhotoViewerOverlay, PhotoStack"
        use="Liste mit Gruppen: Eintrag in eine Gruppe, Gruppe mit ihren Einträgen, Foto auf einen Eintrag; Halten wählt aus, Weiterziehen verschiebt"
      >
        <SortableList
          sections={sections.map((s) => ({ ...s, closed: s.head !== null && !open }))}
          onMove={({ order }) => {
            const before = sections;
            setSections(sectionsAfter(sections, order));
            notify.undo('Reihenfolge geändert', () => setSections(before));
          }}
          onHold={(key) => void notify(`„${key}“ ausgewählt`)}
          photos={{
            entryOf: (photo) => Object.keys(photos).find((key) => photos[key]!.includes(photo)),
            onDrop: ([photo], entry) => {
              const before = photos;
              setPhotos({ Kaffee: strip.map((p) => p.key).filter((p) => p !== photo) });
              notify.undo(`Foto zu „${entry}“ verschoben`, () => setPhotos(before));
            },
          }}
        >
          {(parts) =>
            parts.map(({ head, rows }) => {
              const list = (
                <ItemList onPage lines="all" label={head ?? 'Beispiel Ziehen'}>
                  {rows.map((text) => (
                    <CheckItemRow
                      key={text}
                      sortKey={text}
                      text={text}
                      done={false}
                      onDone={() => {}}
                      onEdit={() => {}}
                      leading={
                        text === 'Kaffee' && (
                          <PhotoThumbsToggle
                            photos={strip}
                            name={text}
                            open={unfolded}
                            onToggle={() => setUnfolded(!unfolded)}
                            controls="design-photos"
                          />
                        )
                      }
                      details={
                        text === 'Kaffee' &&
                        unfolded &&
                        strip.length > 0 && (
                          <PhotoThumbs
                            id="design-photos"
                            photos={strip}
                            name={text}
                            onOpen={setBig}
                            draggable
                          />
                        )
                      }
                    />
                  ))}
                </ItemList>
              );
              if (head === null) return <Fragment key="none">{list}</Fragment>;
              return (
                <Collapsible key={head} open={open} onOpenChange={setOpen}>
                  <SortableHead id={head} name={head} closed={!open}>
                    <SectionToggle onPage>{head}</SectionToggle>
                  </SortableHead>
                  <CollapsibleContent>{list}</CollapsibleContent>
                </Collapsible>
              );
            })
          }
        </SortableList>
        {big && (
          <PhotoViewerOverlay
            title="Kaffee"
            photos={strip}
            shown={big}
            onShow={setBig}
            onClose={() => setBig(null)}
          />
        )}
      </Piece>
      <Piece name="PhotoViewer" use="ein Foto von mehreren groß, mit Pfeilen (Verlauf am Computer)">
        <PhotoViewer
          index={shown}
          count={3}
          onShow={setShown}
          className="h-60 rounded-lg bg-photo-bg"
          picture={(i) => {
            const { key, blob } = picture(`p${i + 1}`);
            return (
              <MealPhoto
                blob={blob}
                blobKey={key}
                alt={`Foto ${i + 1}`}
                className="size-full object-contain"
              />
            );
          }}
        />
      </Piece>
    </Section>
  );
}

/** `AccessSetup` with and without an access, over a state of its own instead of a server. */
function AccessPieces() {
  return (
    <>
      <AccessPiece
        title="Programm mit Zugang"
        start={{ configured: true, createdAt: NOON, lastUsedAt: NOON }}
      />
      <AccessPiece
        title="Programm ohne Zugang"
        start={{ configured: false, createdAt: null, lastUsedAt: null }}
      />
    </>
  );
}

/** A fixed moment, so the pictures of the gallery stay the same. */
const NOON = new Date(2026, 10, 3, 12).getTime();

function AccessPiece({ title, start }: { title: string; start: AccessStatus }) {
  const [status, setStatus] = useState(start);
  return (
    <AccessSetup
      title={title}
      status={status}
      fetchStatus={async () => status}
      createToken={async () => {
        setStatus({ configured: true, createdAt: NOON, lastUsedAt: null });
        return { token: 'beispiel-zugang' };
      }}
      deleteToken={async () => setStatus({ configured: false, createdAt: null, lastUsedAt: null })}
      tokenFields={(token) => ({
        secret: { label: 'Zugang', value: token },
        address: 'https://fleisch-teufel.example/api/steps/import',
      })}
      replaceNote="Der bisherige Zugang hört sofort auf zu gelten; das Programm braucht den neuen."
      deleteNote="Das Programm kann dann nichts mehr senden."
      steps={[{ title: 'Adresse', detail: 'von oben' }, { title: 'Verbindung testen' }]}
    />
  );
}

export function DesignPage() {
  const { theme } = useAppearance();
  const [date, setDate] = useState('2026-12-18');
  const [time, setTime] = useState('12:30');
  const [minutes, setMinutes] = useState<number | null>(45);
  const [amount, setAmount] = useState<Amount>({ portion: GRAMS, quantity: 150 });
  const [scale, setScale] = useState(1);
  const [grams, setGrams] = useState<number | null>(120);
  const [own, setOwn] = useState<number | null>(null);
  const [level, setLevel] = useState<(typeof ACTIVITIES)[number]['value']>('mid');
  const [unit, setUnit] = useState<'week' | 'day'>('week');
  const [startHour, setStartHour] = useState('5');
  const [filter, setFilter] = useState<string | null>('Frontal');
  const [target, setTarget] = useState<'update' | 'new'>('update');
  const [on, setOn] = useState(true);
  const [picked, setPicked] = useState(true);
  const [text, setText] = useState('Haferflocken');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState(['Bowl', 'Müsli-Frühstück']);
  const dropRow = (r: string) => {
    const before = rows;
    setRows(rows.filter((x) => x !== r));
    notify.undo(`„${r}“ entfernt`, () => setRows(before));
  };
  const [dialog, setDialog] = useState<
    | 'form'
    | 'confirm'
    | 'record'
    | 'name'
    | 'nameRefused'
    | 'reanalyze'
    | 'discard'
    | 'discardInvalid'
    | 'discardLog'
    | null
  >(null);
  const [redoHint, setRedoHint] = useState('');
  const [compact, setCompact] = useState<number | null>(12.5);
  const [sex, setSex] = useState<(typeof SEXES)[number]['value'] | null>(null);
  const [compare, setCompare] = useState<'side' | 'slider'>('side');
  const [view, setView] = useState<'verlauf' | 'vergleich' | 'zeitraffer' | 'galerie'>('verlauf');
  const [names, setNames] = useState(['Vorne', 'Seite', 'Hinten']);
  const [standardNames, setStandardNames] = useState(['Frühstück', 'Mittag', 'Abendessen', 'Snacks']);
  const [ownNames, setOwnNames] = useState(['Brunch', 'Kino']);
  const [mealTime, setMealTime] = useState('12:35');
  const [tile, setTile] = useState<'teufel' | 'flamme' | 'blitz'>('teufel');
  const [plan, setPlan] = useState<MacroPlan>(() => planFromPreset('high_protein'));
  const [weekday, setWeekday] = useState(0);
  const [calendarLook, setCalendarLook] = useState<WeekMarksPref>('dots');
  const [calendarDay, setCalendarDay] = useState('2026-12-17');
  const [calendarMonth, setCalendarMonth] = useState('2026-11');
  const [search, setSearch] = useState('');
  const [photo, setPhoto] = useState(0);
  const [scope, setScope] = useState<Scope>('frequent');
  const [scopeFilter, setScopeFilter] = useState<Scope | null>(null);
  const [mealName, setMealName] = useState('Frühstück');
  const [ownName, setOwnName] = useState('Quark-Bowl');
  const [mealOfDay, setMealOfDay] = useState('m1');
  const [foodChoice, setFoodChoice] = useState(FOODS[0]!);
  const [strip, setStrip] = useState(['a', 'b', 'c']);
  const files = useRef<HTMLInputElement>(null);
  const [pageState, setPageState] = useState<'error' | 'skeleton' | null>(null);
  const [weightKg, setWeightKg] = useState(82.4);
  const [hint, setHint] = useState('');
  const [longHint, setLongHint] = useState(LONG_HINT);
  const [chipHint, setChipHint] = useState('');
  const [footerOpen, setFooterOpen] = useState(false);
  const [ingredients, setIngredients] = useState('');
  const [disclosure, setDisclosure] = useState(false);
  const [cardOpen, setCardOpen] = useState(true);
  const [swiped, setSwiped] = useState(['Banane', 'Apfel']);
  // The gallery's pins (`usePinAction` writes the device database; the gallery keeps its own state).
  const [demoPins, setDemoPins] = useState<string[]>(['Skyr Natur']);
  const [demoCreated, setDemoCreated] = useState<string[]>([]);
  const [demoLeft, setDemoLeft] = useState(['Lachs', 'Brokkoli']);
  const [demoPhoto, setDemoPhoto] = useState<PendingPhoto | null>(null);
  const [draftPhoto, setDraftPhoto] = useState<{ state: DraftPhotoState; bytes: DraftPhotoBytes | null }>({
    state: 'keep',
    bytes: null,
  });
  /** A row's pin as `usePinAction` gives it; `creates` names what the first pin saves silently. */
  const demoPin = (name: string, creates?: string): SwipePin => {
    const pinned = demoPins.includes(name);
    return {
      pinned,
      label: pinned ? `„${name}“ nicht mehr anpinnen` : `„${name}“ anpinnen`,
      onToggle: () => {
        const creating = !pinned && creates !== undefined && !demoCreated.includes(name);
        setDemoPins((p) => (pinned ? p.filter((x) => x !== name) : [...p, name]));
        if (creating) setDemoCreated((c) => [...c, name]);
        const message = creating
          ? `„${name}“ ${creates} gespeichert und angepinnt`
          : pinned
            ? `„${name}“ nicht mehr angepinnt`
            : `„${name}“ angepinnt`;
        notify.undo(message, () => {
          setDemoPins((p) => (pinned ? [...p, name] : p.filter((x) => x !== name)));
          if (creating) setDemoCreated((c) => c.filter((x) => x !== name));
        });
      },
    };
  };
  const [conflict, setConflict] = useState(true);
  const [range, setRange] = useState<'7' | '30' | '90' | 'all'>('30');
  const [period, setPeriod] = useState(0);
  const [frame, setFrame] = useState(2);
  const [legendOff, setLegendOff] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [activityOpen, setActivityOpen] = useState(false);
  const [quickKcal, setQuickKcal] = useState<number | null>(null);
  const [nutrientForm, setNutrientForm] = useState(() => initFromFood(DEMO_NUTRIENTS));
  const [ingredientOpen, setIngredientOpen] = useState(false);
  const [askName, setAskName] = useState('Bowl');
  const [torch, setTorch] = useState(true);
  const [chartDay, setChartDay] = useState(4);
  const [markDay, setMarkDay] = useState(2);
  const [compareAt, setCompareAt] = useState(50);
  const [banner, setBanner] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [password, setPassword] = useState('');
  const addSheet = useAddSheet();
  const noteTitleId = useId();

  if (pageState === 'error') return <ErrorPage />;
  if (pageState === 'skeleton') return <PageSkeleton title="Lebensmittel" />;
  return (
    <Page
      title="Designsystem"
      back="/more"
      withTabBar={false}
      footer={
        <Button size="lg" className="w-full" onClick={() => notify.success('Gespeichert')}>
          Hauptaktion der Seite
        </Button>
      }
    >
      <RangeSwitch<ThemePref>
        label="Design der App"
        options={THEMES}
        value={theme}
        onChange={setThemePref}
        className="mb-4"
      />

      <Heading>Eingaben</Heading>

      <Section title="Datum, Zeit, Dauer">
        <Piece name="DateField" use="ein Tag, überall">
          <DateField label="Tag" value={date} max="2026-12-18" onChange={(v) => v && setDate(v)} />
        </Piece>
        <Piece name="TimeField step" use="eine Uhrzeit; step in Sekunden (hier 5 Min.)">
          <TimeField label="Uhrzeit" step={300} value={time} onChange={(v) => v && setTime(v)} />
        </Piece>
        <Piece
          name="TimeTrigger"
          use="eine Uhrzeit hinter einem Text (die Zeit über einer Mahlzeit); zählt erst beim Verlassen"
        >
          <TimeTrigger
            label={`Mittagessen um ${mealTime}, Uhrzeit ändern`}
            value={mealTime}
            onCommit={(v) => {
              setMealTime(v);
              notify.success(`Mittagessen auf ${v} geändert`);
            }}
            className="tabular text-base font-medium text-muted-foreground"
          />
        </Piece>
        <Piece name="DateField + TimeField nebeneinander" use="Tag und Uhrzeit (Foto-Zeitdialog)">
          <div className="grid grid-cols-2 gap-3" data-testid="date-time-pair">
            <DateField label="Datum" value={date} max="2026-12-18" onChange={(v) => v && setDate(v)} />
            <TimeField label="Zeit" value={time} onChange={(v) => v && setTime(v)} />
          </div>
        </Piece>
        <Piece name="DurationField" use="Dauer in Minuten">
          <DurationField value={minutes} onCommit={setMinutes} />
        </Piece>
      </Section>

      <Section title="Mengen und Zahlen">
        <Piece name="AmountEditor" use="Menge eines Lebensmittels">
          <AmountEditor
            name="Banane"
            unit="g"
            portions={PORTIONS}
            value={amount}
            onChange={setAmount}
            onCommit={setAmount}
          />
        </Piece>
        <Piece name="TotalAmount" use="ganze Mahlzeit skalieren">
          <TotalAmount
            id="design-scale"
            scale={scale}
            baseGrams={420}
            label="Gegessen gesamt"
            onCommit={setScale}
          />
        </Piece>
        <Piece name="TapeMeasure" use="Körpergewicht: Maßband plus Feld (Gewichtsdialog)">
          <div className="grid gap-4">
            <TapeMeasure
              value={weightKg}
              onChange={setWeightKg}
              step={0.05}
              visibleRange={0.5}
              label="Gewicht in Kilogramm"
            />
            <NumberField
              label="Genauer Wert"
              decimals={2}
              unit="kg"
              value={weightKg}
              onValueChange={(v) => v !== null && setWeightKg(v)}
            />
          </div>
        </Piece>
        <Piece name="NumberField" use="eine Zahl, Einheit im Feld">
          <NumberField label="Eiweiß" integer value={grams} onValueChange={setGrams} unit="g" />
        </Piece>
        <Piece
          name='NumberField size="compact"'
          use="schmales Feld in einer dichten Zeile (Nährwerte), width sm oder md"
        >
          <div className="flex items-center justify-between gap-2 text-sm">
            <span id="design-compact-label">Eiweiß</span>
            <NumberField
              aria-labelledby="design-compact-label"
              size="compact"
              value={compact}
              onValueChange={setCompact}
              unit="g"
            />
          </div>
        </Piece>
        <Piece name="ComputedValueField · berechnet" use="berechnet oder eigene Zahl">
          <ComputedValueField
            label="Verbrauch"
            marks={['Standardgewicht']}
            computed={312}
            own={own}
            onOwnChange={setOwn}
            unit="kcal"
            tone="exercise"
            note="(MET 9,8 − 1) × 80,8 kg × 0,8 h"
          />
        </Piece>
        <Piece name="ComputedValueField · nur Anzeige" use="berechnet, nicht änderbar (Training-Editor)">
          <ComputedValueField label="Verbrauch" computed={412} unit="kcal" tone="exercise" />
        </Piece>
        <Piece
          name='ComputedValueField layout="field"'
          use="in einem Formular aus normalen Feldern (Eingeben)"
        >
          <ComputedValueField
            layout="field"
            label="Kalorien"
            computed={436}
            own={quickKcal}
            onOwnChange={setQuickKcal}
            unit="kcal"
            tone="neutral"
          />
        </Piece>
      </Section>

      <Section title="Auswahl">
        <Piece
          name="Field + RangeSwitch"
          use="Beschriftung über einer Auswahl ohne eigenes Label, Fehler am Feld; value null: nichts gewählt"
        >
          <Field label="Geschlecht" error={sex ? undefined : 'Bitte wählen'}>
            {(labelId) => (
              <RangeSwitch aria-labelledby={labelId} options={SEXES} value={sex} onChange={setSex} />
            )}
          </Field>
        </Piece>
        <Piece name="RangeSwitch" use="eine aus 2 bis 5 kurzen">
          <RangeSwitch
            label="Kalorien pro"
            options={[
              { value: 'week', label: 'Woche' },
              { value: 'day', label: 'Tag' },
            ]}
            value={unit}
            onChange={setUnit}
          />
        </Piece>
        <Piece name='RangeSwitch icon iconsFrom="sm"' use="Icon vor dem Wort, auf dem Telefon ohne">
          <RangeSwitch
            label="Ansicht"
            iconsFrom="sm"
            options={[
              { value: 'verlauf', label: 'Verlauf', icon: <icons.IconChart aria-hidden /> },
              { value: 'vergleich', label: 'Vergleich', icon: <icons.IconCompare aria-hidden /> },
              { value: 'zeitraffer', label: 'Zeitraffer', icon: <icons.IconPlay aria-hidden /> },
              { value: 'galerie', label: 'Galerie', icon: <icons.IconGallery aria-hidden /> },
            ]}
            value={view}
            onChange={setView}
          />
        </Piece>
        <Piece name='RangeSwitch size="lg"' use="48 px neben Bildern">
          <RangeSwitch
            label="Ansicht"
            size="lg"
            options={[
              { value: 'side', label: 'Nebeneinander' },
              { value: 'slider', label: 'Schieber' },
            ]}
            value={compare}
            onChange={setCompare}
          />
        </Piece>
        <Piece name="ChoiceList" use="eine aus 3 bis 7, oder mit Erklärung">
          <ChoiceList
            label="Aktivität"
            value={level}
            onChange={setLevel}
            options={ACTIVITIES}
            className="-mx-4"
          />
        </Piece>
        <Piece name="Select" use="eine aus 8 und mehr, oder in einer dichten Formularzeile">
          <Select value={startHour} onValueChange={setStartHour}>
            <SelectTrigger className="w-full" aria-label="Der Tag beginnt um">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {['0', '1', '2', '3', '4', '5', '6', '7', '8'].map((h) => (
                <SelectItem key={h} value={h}>
                  {h}:00 Uhr
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Piece>
        <Piece
          name='Select size="multiline"'
          use="ein langer Wert, der umbricht (Lebensmittel mit Marke und kcal)"
        >
          <Select value={foodChoice} onValueChange={setFoodChoice}>
            <SelectTrigger size="multiline" className="w-full" aria-label="Lebensmittel aus der Datenbank">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FOODS.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Piece>
        <Piece
          name="SearchScopeTabs (Tabs)"
          use="Bereiche einer Suche (Lebensmittel, Training); der filternde trägt ein X, Tipp darauf hebt ihn auf"
        >
          <SearchScopeTabs
            tabs={SCOPES}
            value={scopeFilter ?? scope}
            filter={scopeFilter}
            controls="design-scope-results"
            onPick={(t) => {
              setScope(t);
              setScopeFilter(t === scopeFilter ? null : t);
            }}
          />
          <p id="design-scope-results" className="mt-2 text-sm text-muted-foreground">
            {scopeFilter ? `Gefiltert: ${SCOPES.find((t) => t.id === scopeFilter)!.label}` : 'Alles'}
          </p>
        </Piece>
        <Piece name="ChoiceChips" use="Filter über einer Liste, häufige Werte neben einem Feld">
          <ChoiceChips
            label="Pose"
            options={FILTERS}
            value={filter}
            onChange={(f) => setFilter(f)}
            allowNone
            add={{ label: 'Pose', onAdd: () => notify.success('Neue Pose') }}
          />
        </Piece>
        <Piece name="ActionChips" use="Chips, die etwas tun (Hinweiswörter, + Öl 10 g)">
          <ActionChips
            label="Häufige Hinweise"
            items={['mit Butter gebraten', 'halbe Portion'].map((h) => ({
              label: h,
              onClick: () => setChipHint((t) => (t ? `${t}, ${h}` : h)),
            }))}
          />
          <p aria-live="polite" className="mt-2 text-sm text-muted-foreground">
            {chipHint || 'Noch kein Hinweis'}
          </p>
        </Piece>
        <Piece
          name="ActionChips · eine Zeile"
          use="Vorschläge über dem Feld einer Liste, lange Texte gekürzt"
        >
          <ActionChips
            oneLine
            label="Vorschläge"
            items={['Milch 3,5 %', 'Mineralwasser, still, der Sechserpack aus dem Angebot', 'Mandeln'].map(
              (text) => ({ label: text, onClick: () => setChipHint(text) }),
            )}
          />
        </Piece>
        <Piece name="ChoiceList · zwei" use="zwei Wege, einen Dialog abzuschließen">
          <ChoiceList
            label="Speichern als"
            value={target}
            onChange={setTarget}
            options={[
              { value: 'update', title: '„Beintag“ aktualisieren' },
              { value: 'new', title: 'Als neues Training speichern' },
            ]}
            className="-mx-4"
          />
        </Piece>
        <Piece name="SwitchRow" use="an oder aus, wirkt sofort">
          <SwitchRow label="Training anrechnen" checked={on} onCheckedChange={setOn} className="-mx-4" />
        </Piece>
        <Piece name="CheckboxRow" use="mehrere auswählen (die Zeile ist das Tippziel)">
          <CheckboxRow checked={picked} onCheckedChange={setPicked} label="Essen" className="-mx-4" />
        </Piece>
        <Piece name="ChoiceTiles" use="eine von wenigen Optionen als Bild (App-Icon, Figur)">
          <ChoiceTiles
            label="Figur"
            value={tile}
            onChange={setTile}
            options={[
              {
                value: 'teufel',
                label: 'Teufel',
                picture: <TeufelIcon name="daemonenschaedel-1" className="size-12" />,
              },
              {
                value: 'flamme',
                label: 'Flamme',
                picture: <TeufelIcon name="flamme-1" className="size-12" />,
              },
              {
                value: 'blitz',
                label: 'Blitz',
                picture: <TeufelIcon name="blitz-1" className="size-12" />,
                onRemove: () => notify.success('Gelöscht'),
                removeLabel: '„Blitz“ löschen',
              },
            ]}
          />
        </Piece>
        <Piece name="WeekdayPicker" use="welcher Wochentag im Formular darunter">
          <WeekdayPicker
            label="Wochentag"
            value={weekday}
            onChange={setWeekday}
            sub={(i) => fmt0(i < 5 ? 2300 : 2600)}
          />
        </Piece>
      </Section>

      <Section title="Kalender">
        <Piece name="StripDay" use="ein Tag der Wochenleiste und des Kalenders, die eine Zeichnung">
          <div className="grid grid-cols-7">
            {CALENDAR_WEEK.map(({ weekday, date: d, mark }) => (
              <span
                key={d}
                className={stripDayClass({ mark, selected: false, today: false, variant: calendarLook })}
              >
                <StripDay
                  weekday={weekday}
                  day={parseISODate(d).getDate()}
                  mark={mark}
                  selected={false}
                  variant={calendarLook}
                />
              </span>
            ))}
          </div>
        </Piece>
        <Piece
          name="MonthGrid"
          use="die Tage eines Monats (nur im Kalender des Tagebuchs), MonthWeekdays darüber"
        >
          <RangeSwitch
            label="Darstellung der Tage"
            value={calendarLook}
            onChange={setCalendarLook}
            options={[
              { value: 'dots', label: 'Punkte' },
              { value: 'ringArc', label: 'Ring' },
              { value: 'field', label: 'Feld' },
              { value: 'fieldFrame', label: 'Rahmen' },
            ]}
            className="mb-4"
          />
          <div className="-mx-4">
            <MonthWeekdays />
            <MonthGrid
              month="2026-12"
              marks={CALENDAR_MARKS}
              selected={calendarDay}
              today="2026-12-22"
              variant={calendarLook}
              onPick={setCalendarDay}
            />
          </div>
        </Piece>
        <Piece name="YearGrid" use="die Monate eines Jahres als kleine Bilder (nur unter „Jahre“)">
          <div className="-mx-4">
            <YearGrid
              year={2026}
              marks={CALENDAR_YEAR}
              selected={calendarMonth}
              today="2026-12-22"
              first="2026-11-30"
              variant={calendarLook}
              onPick={setCalendarMonth}
            />
          </div>
        </Piece>
      </Section>

      <Section title="MacroPlanPicker">
        <MacroPlanPicker plan={plan} onChange={setPlan} kcal={2300} weightKg={80}>
          <Button variant="outline" onClick={() => notify.success('Makros übernommen')}>
            Makros übernehmen
          </Button>
        </MacroPlanPicker>
      </Section>

      <Section title="Text">
        <Piece name="SearchField" use="eine Liste durchsuchen (in headerExtra)">
          <SearchField
            label="Lebensmittel suchen"
            placeholder="Lebensmittel suchen…"
            value={search}
            onChange={setSearch}
          />
        </Piece>
        <Piece
          name="TextField"
          use="eine Zeile: Label, Hinweis oder Fehler darunter, enterKeyHint, autoComplete"
        >
          <div className="grid gap-4">
            <TextField label="Name" value={text} onChange={setText} hint="Erscheint in der Suche" />
            <TextField
              label="E-Mail"
              type="email"
              inputMode="email"
              autoComplete="email"
              value="anna@"
              onChange={() => {}}
              error="Keine gültige E-Mail-Adresse"
            />
          </div>
        </Piece>
        <Piece name="NameField" use="der Name in einem Dialog, der etwas speichert (Enter bestätigt)">
          <NameField
            value={askName}
            onChange={setAskName}
            onEnter={() => notify.success(`„${askName}“ gespeichert`)}
            autoFocus={false}
          />
        </Piece>
        <Piece name="CopyField" use="ein Wert zum Kopieren in eine andere App (Zugang, Adresse)">
          <CopyField label="Adresse" value="https://fleisch-teufel.example/api/steps/import" />
        </Piece>
        <Piece
          name="HintField"
          use="Hinweis zu einer Analyse: eine Zeile, wächst bis etwa sechs; Zähler nahe der Grenze"
        >
          <div className="grid gap-4">
            <HintField label="Hinweis für die Analyse (optional)" value={hint} onChange={setHint} />
            <HintField label="Beschreibung der Mahlzeit" value={longHint} onChange={setLongHint} />
          </div>
        </Piece>
        <Piece name="TextAreaField" use="mehrere Zeilen: Label, Hinweis oder Fehler darunter">
          <div className="grid gap-4">
            <TextAreaField label="Notiz" value={note} onChange={setNote} />
            <TextAreaField
              label="Zutaten"
              value={ingredients}
              onChange={setIngredients}
              error={ingredients.trim() ? undefined : 'Zutaten fehlen'}
            />
          </div>
        </Piece>
        <Piece
          name="TextAreaField labelledBy"
          use="das eine Feld einer Karte, die der Kartentitel benennt (Notiz des Tages)"
        >
          <Section title={<span id={noteTitleId}>Notiz</span>} className="mb-0">
            <SectionBody>
              <TextAreaField
                labelledBy={noteTitleId}
                placeholder="Wie lief der Tag?"
                value={note}
                onChange={setNote}
              />
            </SectionBody>
          </Section>
        </Piece>
      </Section>

      <Heading>Aufbau</Heading>

      <Section title="Section" action={<Badge variant="secondary">action</Badge>}>
        <Piece
          name="RowButton"
          use="Zeile, die auf der Seite etwas tut (rowClass als Knopf; eine Seite: Link mit rowWithLinkClass)"
        >
          <div className="-mx-4">
            <RowButton onClick={() => notify.success('Eingetragen')}>
              <IconTraining className="size-5 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Beintag</span>
                <span className="block text-xs text-muted-foreground">3 Aktivitäten · 75 Min.</span>
              </span>
              <span className="tabular text-sm text-muted-foreground">412 kcal</span>
            </RowButton>
            <RowButton suggested onClick={() => notify.success('Eingetragen')}>
              <span className="text-sm font-medium">suggested: passt zum aktuellen Wert</span>
              <span className="ml-auto text-sm font-bold">10 Min.</span>
              <RowIcon tone="bolus" filled icon={<IconCheck aria-hidden />} />
            </RowButton>
          </div>
        </Piece>
        <Piece name="FooterRow" use="Fußzeile einer Karte: rechts öffnet eine Seite, unten klappt auf">
          <div className="-mx-4">
            <FooterRow icon="right" onClick={() => notify.success('Alle Trainings')}>
              Alle Trainings
            </FooterRow>
            <FooterRow icon="down" aria-expanded={footerOpen} onClick={() => setFooterOpen(!footerOpen)}>
              Ältere Einträge (12)
            </FooterRow>
            {footerOpen && <p className="px-4 pb-4 text-sm text-muted-foreground">12 ältere Einträge</p>}
          </div>
        </Piece>
        <Piece name="DisclosureRow" use="klappt einen Teil auf (Meals in der Suche, ältere Einträge)">
          {/* Edge to edge like in a card (ProgressPage): the wrapper takes the negative margin, the row its
              16 px, so its arrow ends where the arrow of FooterRow ends. */}
          <Collapsible open={disclosure} onOpenChange={setDisclosure} className="-mx-4">
            <DisclosureRow className="px-4">Meals (3)</DisclosureRow>
            <CollapsibleContent>
              <p className="px-4 pb-4 text-sm text-muted-foreground">Bowl, Müsli-Frühstück, Beintag-Shake</p>
            </CollapsibleContent>
          </Collapsible>
        </Piece>
        <Piece
          name="SwipeRow"
          use="nach rechts kopiert; kurz halten und weiterziehen pinnt (wo der Finger loslässt, entscheidet); nach links löscht oder lässt weg (Rückgängig)"
        >
          <ItemList onPage label="Beispiel Wischen" data-swipe-demo="list">
            <ItemRow
              data-swipe-demo="copy-pin"
              onOpen={() => notify.success('Haferflocken')}
              title="Haferflocken"
              subtitle="50 g"
              value={{ value: '186', unit: 'kcal' }}
              onCopy={() => notifyCopied('Haferflocken')}
              pin={demoPin('Haferflocken')}
              pinned={demoPins.includes('Haferflocken')}
              onPage
            />
            <ItemRow
              data-swipe-demo="pinned"
              onOpen={() => notify.success('Skyr Natur')}
              title="Skyr Natur"
              subtitle="1 × Becher (450 g)"
              value={{ value: '279', unit: 'kcal' }}
              onCopy={() => notifyCopied('Skyr Natur')}
              pin={demoPin('Skyr Natur')}
              pinned={demoPins.includes('Skyr Natur')}
              onPage
            />
            <ItemRow
              data-swipe-demo="creates"
              onOpen={() => notify.success('Kaffee to go')}
              title="Kaffee to go"
              subtitle="Schnelleingabe"
              value={{ value: '120', unit: 'kcal' }}
              onCopy={() => notifyCopied('Kaffee to go')}
              pin={demoPin('Kaffee to go', 'als eigenes Lebensmittel')}
              pinned={demoPins.includes('Kaffee to go')}
              onPage
            />
            <ItemRow
              data-swipe-demo="copy"
              onOpen={() => notify.success('Radfahren')}
              title="Radfahren"
              subtitle="45 Min."
              value={{ value: '380', unit: 'kcal', tone: 'exercise' }}
              onCopy={() => notifyCopied('Radfahren')}
              onPage
            />
            {swiped.map((n) => (
              <ItemRow
                key={n}
                data-swipe-demo={`delete-${n}`}
                onOpen={() => notify.success(n)}
                title={n}
                value={{ value: '150', unit: 'kcal' }}
                onCopy={() => notifyCopied(n)}
                pin={demoPin(n)}
                pinned={demoPins.includes(n)}
                onPage
                onDelete={() => {
                  const before = swiped;
                  setSwiped(swiped.filter((x) => x !== n));
                  notify.undo(`„${n}“ gelöscht`, () => setSwiped(before));
                }}
              />
            ))}
            {demoLeft.map((n) => (
              <ItemRow
                key={n}
                data-swipe-demo={`leave-${n}`}
                onOpen={() => notify.success(n)}
                title={n}
                value={{ value: '90', unit: 'kcal' }}
                onCopy={() => notifyCopied(n)}
                pin={demoPin(n)}
                pinned={demoPins.includes(n)}
                trailing={
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label={`„${n}“ weglassen`}
                    onClick={() => setDemoLeft(demoLeft.filter((x) => x !== n))}
                  >
                    <IconRemove className="size-5 text-muted-foreground" aria-hidden />
                  </Button>
                }
                onPage
                leftKind="leaveOut"
                onDelete={() => {
                  const before = demoLeft;
                  setDemoLeft(demoLeft.filter((x) => x !== n));
                  notify.undo(`„${n}“ weggelassen`, () => setDemoLeft(before));
                }}
              />
            ))}
          </ItemList>
        </Piece>
        <Piece
          name="SwipeRow ohne ItemRow"
          use="um eine eigene Zeile (Tagebuch); ohne Kopieren nur nach links (Schritte, Bolus, offene Analyse)"
        >
          <ul role="list" className="-mx-4 divide-y divide-border/70">
            <li>
              <SwipeRow
                deleteLabel="Schritte löschen"
                onDelete={() => notify.undo('„Schritte“ gelöscht', () => {})}
              >
                <RowButton onClick={() => notify.success('Schritte')}>
                  <RowTitle text="Schritte" className="flex-1 font-medium" />
                  <span className="tabular text-sm text-muted-foreground">8 412</span>
                </RowButton>
              </SwipeRow>
            </li>
          </ul>
        </Piece>
        <Piece
          name="DraftPhoto"
          use="das Foto im Editor eines gespeicherten Meals oder Trainings, am Entwurf: verkleinert, wartet bis „Speichern“"
        >
          <div className="-mx-4 -mb-4">
            <DraftPhoto
              name="Overnight Oats"
              draftKey="demoDraft"
              savedPhotoId={null}
              state={draftPhoto.state}
              pending={draftPhoto.bytes}
              store={async (bytes) => setDraftPhoto((d) => ({ ...d, bytes }))}
              onChange={(state) => setDraftPhoto((d) => ({ ...d, state }))}
            />
          </div>
        </Piece>
        <Piece
          name="RecordPhoto"
          use="die Karte, die DraftPhoto zeichnet: aufnehmen, aus der Mediathek, ändern, entfernen"
        >
          <div className="-mx-4 -mb-4">
            <RecordPhoto
              name="Beintag"
              photoId={null}
              pending={demoPhoto}
              onPick={async (file) =>
                setDemoPhoto({ bytes: await file.arrayBuffer(), type: file.type, key: `demo:${Date.now()}` })
              }
              onRemove={() => setDemoPhoto(null)}
            />
          </div>
        </Piece>
        <Piece name="PinMark" use="angepinnt: das Zeichen fest vor dem Namen, in Zeilen nur über RowTitle">
          <PinMark />
        </Piece>
        <Piece
          name="RowTitle"
          use="der Name jeder Listenzeile: die Nadel fest davor, ein zu langer Name läuft beim ersten Erscheinen zweimal durch, dann abgeschnitten; still im Tagesbild"
        >
          <div className="grid w-48 gap-2">
            <RowTitle text="Haferflocken" pinned className="font-medium" />
            <RowTitle text="Skyr Natur mit extra viel Eiweiß" pinned className="font-medium" />
            <RowTitle text="Zweites Frühstück nach dem Training" still className="font-medium" />
          </div>
        </Piece>
        <Piece
          name="MarqueeText"
          use="eine Zeile, die nicht passt, läuft beim ersten Erscheinen zweimal durch, dann abgeschnitten; Tippen lässt sie noch einmal laufen (Name einer Mahlzeit; Zeilen über RowTitle)"
        >
          <div className="w-40 font-semibold">
            <MarqueeText text="Zweites Frühstück nach dem Training" />
          </div>
        </Piece>
        <Piece
          name="NameTitle"
          use="der Name eines eigenen Dings als Seitentitel auf dem Seitengrund: bricht um, ein Tipp öffnet „Umbenennen“; ohne Namen „Neues Meal“"
        >
          <div className="w-56">
            <NameTitle name={ownName} empty="Neues Meal" onRename={setOwnName} maxLength={60} />
          </div>
        </Piece>
        <Piece name="TextLink" use="Text, der etwas tut">
          <div className="flex gap-4">
            <TextLink onClick={() => notify.success('Wiederholt')}>Wiederholen</TextLink>
            <TextLink tone="quiet" onClick={() => notify.success('Tage abgeschlossen')}>
              Alle vergangenen Tage abschließen
            </TextLink>
          </div>
        </Piece>
        <Piece
          name="InlineTarget"
          use="Wort oder Wert in einer Kopfzeile, das etwas öffnet; ohne Pfeil, ein Druck dunkelt es ab"
        >
          <InlineTarget onClick={() => notify.success('Uhrzeit')}>12:30</InlineTarget>
        </Piece>
        <Piece
          name="InlineTarget twoLine"
          use="Wert mit zweiter Zeile in der Kopfzeile (die Mahlzeit, in die eingetragen wird)"
        >
          <div className="flex justify-end">
            <InlineTarget twoLine onClick={() => notify.success('Mahlzeit')}>
              <span className="flex flex-col items-end">
                <span className="text-sm font-medium">Mittagessen</span>
                <span className="tabular text-xs text-muted-foreground">12:30</span>
              </span>
            </InlineTarget>
          </div>
        </Piece>
        <Piece name="DashedAddButton" use="Zutat, Aktivität, Pose hinzufügen, innerhalb eines Editors">
          <DashedAddButton onClick={() => notify.success('Aktivität hinzufügen')}>
            Aktivität hinzufügen
          </DashedAddButton>
        </Piece>
        <Piece
          name="DashedAddButton asChild"
          use="als Link: Eigenes Lebensmittel anlegen, Mahlzeit hinzufügen"
        >
          <DashedAddButton asChild>
            <Link to="/design" onClick={() => notify.success('Eigenes Lebensmittel anlegen')}>
              Eigenes Lebensmittel anlegen
            </Link>
          </DashedAddButton>
        </Piece>
        <Piece name='DashedAddButton size="lg"' use="Ablagefläche beim Ziehen (Neue Mahlzeit)">
          <DashedAddButton size="lg" onClick={() => notify.success('Neue Mahlzeit')}>
            Neue Mahlzeit <span className="font-normal">Mittagessen</span>
          </DashedAddButton>
        </Piece>
        <Piece name="Badge" use="kleine Marke an einer Zeile">
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">geändert</Badge>
            <Badge variant="outline">Neu</Badge>
          </div>
        </Piece>
        <Piece name="Badge · Bedeutung" use="exercise, good, warn, bolus, muted: Marken mit einer Bedeutung">
          <div className="flex flex-wrap gap-2">
            <Badge variant="exercise">23× eingetragen</Badge>
            <Badge variant="good">Gesichert</Badge>
            <Badge variant="warn">Kalorienziel zu niedrig</Badge>
            <Badge variant="bolus" role="img" aria-label="Essenszeit">
              <icons.IconBolus aria-hidden />
            </Badge>
            <Badge variant="muted">
              <icons.IconNight aria-hidden />
              Fr
            </Badge>
          </div>
        </Piece>
        <Piece name="ListHeading inset" use="Überschrift einer Liste innerhalb einer Karte">
          <ListHeading inset>Zuletzt</ListHeading>
          <p className="text-sm text-muted-foreground">Inhalt der Karte</p>
        </Piece>
        <Piece name="GlucoseValue" use="der aktuelle Zuckerwert mit Trend, als value eines Stat (Bolus)">
          <StatGrid columns={4}>
            {(
              [
                [12.4, 'DoubleUp', 0],
                [9.1, 'SingleUp', 1],
                [8, 'FortyFiveUp', 2],
                [6.8, 'Flat', 3],
                [5.2, 'FortyFiveDown', 4],
                [4.4, 'SingleDown', 5],
                [10.3, 'DoubleDown', 6],
                [7.4, 'unknown', 7],
              ] as const
            ).map(([mmol, trend, minutes]) => (
              <Stat
                key={trend}
                label="Blutzucker"
                value={<GlucoseValue mmol={mmol} trend={trend} />}
                sub={fmtMinutesAgo(minutes)}
              />
            ))}
          </StatGrid>
        </Piece>
        <Piece name="EmptyState" use="nichts da, mit dem nächsten Schritt">
          <EmptyState icon={<IconTraining />} title="Noch keine Trainings">
            <Button variant="outline" className="mt-2" onClick={() => notify.success('Neues Training')}>
              <IconAdd /> Neues Training
            </Button>
          </EmptyState>
        </Piece>
        <Piece
          name="EmptyState compact"
          use="nichts da, innerhalb einer Karte und unter einer Überschrift; ohne Icon, ohne Punkt"
        >
          <EmptyState compact title="Noch keine Wiegungen in diesem Zeitraum" className="px-0">
            <TextLink onClick={() => notify.success('Gewicht eintragen')}>Gewicht eintragen</TextLink>
          </EmptyState>
        </Piece>
        <Piece
          name="Skeleton + useDelayed"
          use="nur für Serverabfragen, erst nach 300 ms; beim Lesen vom Gerät nichts"
        >
          <Skeleton className="h-11" />
        </Piece>
        <Piece
          name="Spinner"
          use="das eine Lade- und Arbeitszeichen; size 4 (Text, Knopf), 5 (Zeile, Vorschaubild), 6 (Kopf); label macht es zum Status"
        >
          <div className="flex flex-wrap items-center gap-4">
            <Spinner />
            <Spinner size={5} />
            <Spinner size={6} />
            <span className="text-muted-foreground">
              <Spinner size={5} label="Wird geladen" />
            </span>
          </div>
        </Piece>
        <Piece name="Button busy" use="eine Aktion läuft: gesperrt, Spinner vor dem Wort, das Wort bleibt">
          <div className="flex flex-wrap gap-2">
            <Button busy>Speichern</Button>
            <Button variant="outline" busy>
              Verwerfen
            </Button>
          </div>
        </Piece>
      </Section>

      <Section
        title="Section subtitle meta"
        subtitle="3 Fotos"
        meta={<span>520 kcal</span>}
        action={<Badge variant="secondary">action</Badge>}
      >
        <SectionBody>
          <p className="text-sm">SectionBody: der Inhalt jeder Karte (px-4 pb-4, gap-4)</p>
        </SectionBody>
        <SectionBody divided>
          <p className="text-sm">SectionBody divided: zweiter Teil mit Linie</p>
        </SectionBody>
      </Section>
      {/* "Kartenkopf, voll": the fullest card head of the diary (a long name, kcal, the syringe and the one menu).
          `Section` alone draws title column and the head cluster (`head-icons`); the head checks measure it.
          As in the meal card: a tap on the name picks the name, the rest of the head row (kcal, chevron)
          is the link to the meal's page (`Section link`). */}
      <Section
        title={
          <InlineTarget
            aria-label="Kuchen bei Oma nach dem langen Spaziergang, Name ändern"
            className="min-w-11 text-left font-semibold"
            onClick={() => notify.success('Name wählen')}
          >
            <MarqueeText text="Kuchen bei Oma nach dem langen Spaziergang" replay={false} />
          </InlineTarget>
        }
        meta="1.250 kcal"
        link={{ to: { to: '/design' }, label: 'Kuchen bei Oma nach dem langen Spaziergang, 1.250 kcal' }}
        action={
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Kartenkopf Bolus"
              data-head-indicator=""
              onClick={() => notify.success('Bolus')}
            >
              <IconBolus className="size-5 text-bolus" aria-hidden />
            </Button>
            <HeadMenu
              label="Kartenkopf Aktionen"
              items={[
                {
                  kind: 'destructive',
                  label: 'Mahlzeit löschen',
                  onSelect: () => notify.undo('„Kuchen“ gelöscht', () => {}),
                },
                { kind: 'copy', label: 'Kopieren', onSelect: () => notifyCopied('Kuchen bei Oma') },
                {
                  kind: 'save',
                  save: {
                    thing: 'Meal',
                    defaultName: 'Kuchen bei Oma',
                    onSaveNew: (name) => void notify.success(`„${name}“ gespeichert`),
                  },
                },
                {
                  kind: 'paste',
                  label: '„Quark-Bowl“ einfügen',
                  onSelect: () => notify.undo('„Quark-Bowl“ eingefügt', () => {}),
                },
                {
                  kind: 'yesterday',
                  label: 'Wie gestern eintragen',
                  onSelect: () => notify.undo('Wie gestern eingetragen', () => {}),
                },
                // A link item, as in the diary: it opens a page.
                { kind: 'add', label: 'Essen eintragen', link: { to: '/design' } },
              ]}
            />
          </>
        }
      >
        <SectionBody>
          <p className="text-sm">Kartenkopf, voll: langer Name, kcal, Spritze und das eine Menü</p>
        </SectionBody>
      </Section>
      <Section
        title="Training"
        meta={<span>1.050 kcal</span>}
        action={
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Training Schritte abrufen"
              data-head-indicator=""
              onClick={() => notify.success('Schritte')}
            >
              <IconSteps className="size-5 text-exercise" aria-hidden />
            </Button>
            <HeadMenu
              label="Training Aktionen"
              items={[
                {
                  kind: 'add',
                  label: 'Training eintragen',
                  onSelect: () => notify.success('Training eintragen'),
                },
                {
                  kind: 'paste',
                  label: '„Laufen“ einfügen',
                  onSelect: () => notify.undo('„Laufen“ eingefügt', () => {}),
                },
                { kind: 'copy', label: 'Kopieren', onSelect: () => notifyCopied('Training 20.12.') },
                {
                  kind: 'destructive',
                  label: 'Alle Trainings löschen',
                  onSelect: () => notify.undo('Trainings gelöscht', () => {}),
                },
              ]}
            />
          </>
        }
      >
        <SectionBody>
          <p className="text-sm">Kartenkopf, voll: Titel, kcal, Schritte und das eine Menü</p>
        </SectionBody>
      </Section>
      {/* A long plain title runs in one line (`MarqueeText`); subtitle, meta and the menu keep their width. */}
      <Section
        title="Abendessen nach dem langen Spaziergang am Sonntag"
        subtitle="3 Fotos"
        meta={<span>820 kcal</span>}
        action={
          <HeadMenu
            label="Langer Titel Aktionen"
            items={[
              { kind: 'add', label: 'Fotos hochladen', onSelect: () => notify.success('Fotos hochladen') },
            ]}
          />
        }
      >
        <SectionBody>
          <p className="text-sm">Kartenkopf, voll: langer Titel in einer Zeile</p>
        </SectionBody>
      </Section>
      <Section>
        <SectionBody>
          <p className="text-sm">SectionBody ohne Titel: beginnt mit pt-4</p>
        </SectionBody>
      </Section>
      <Section
        title="SectionTextAction"
        action={
          <SectionTextAction variant="ghost-destructive" onClick={() => notify.success('Alle löschen')}>
            Alle löschen
          </SectionTextAction>
        }
      >
        <ItemList label="Beispiel Kopfwort">
          <ItemRow
            title="Ein Wort im Kartenkopf"
            subtitle="endet auf der Kante der Kästen darunter"
            trailing={
              <RowAction
                aria-label="Beispiel wiederherstellen"
                onClick={() => notify.success('Wiederhergestellt')}
              >
                Wiederherstellen
              </RowAction>
            }
          />
        </ItemList>
      </Section>

      <Collapsible open={cardOpen} onOpenChange={setCardOpen}>
        <Section>
          <SectionToggle>SectionToggle: der Kartentitel klappt die Karte</SectionToggle>
          <CollapsibleContent>
            <SectionBody>
              <p className="text-sm">Inhalt der aufgeklappten Karte (Kurzbefehl, offene Analysen)</p>
            </SectionBody>
          </CollapsibleContent>
        </Section>
      </Collapsible>

      <EntryListPieces />
      <SortPieces />

      <Section title="Seitenzustände">
        <Piece name="NotFoundPage" use="Datensatz fehlt (unbekannt, gelöscht, noch nicht synchronisiert)">
          <TextLink asChild>
            <Link to="/meals/$mealId" params={{ mealId: 'gibt-es-nicht' }}>
              Beispiel öffnen
            </Link>
          </TextLink>
        </Piece>
        <Piece name="ErrorPage" use="Routenfehler: Neu laden, Zum Tagebuch">
          <TextLink onClick={() => setPageState('error')}>Beispiel öffnen</TextLink>
        </Piece>
        <Piece name="PageSkeleton" use="eine Seite wartet auf den Server, erst nach 300 ms (useDelayed)">
          <TextLink onClick={() => setPageState('skeleton')}>Beispiel öffnen</TextLink>
        </Piece>
        <Piece name="BrandHeader" use="Logo und Name: Über, Login (size lg)">
          <BrandHeader>
            <p>Version 1.0</p>
          </BrandHeader>
        </Piece>
        <Piece name="AnalyzingOverlay box" use="Analyse ohne Foto (eine Beschreibung)">
          <AnalyzingOverlay box title="Analysiere Beschreibung…" />
        </Piece>
        <Piece name="AnalyzingOverlay" use="über einem Foto, solange Claude es ansieht (Mahlzeit, Etikett)">
          <div className="relative h-40 overflow-hidden rounded-lg bg-photo-surface">
            <AnalyzingOverlay />
          </div>
        </Piece>
      </Section>

      <Section title="Diagramme">
        <Piece
          name="RangeSwitch"
          use="der Zeitraum einer Karte (erste Zeile darin) oder der Seite; auch Tempo"
        >
          <RangeSwitch
            label="Zeitraum"
            options={[
              { value: '7', label: '7 T' },
              { value: '30', label: '30 T' },
              { value: '90', label: '90 T' },
              { value: 'all', label: 'Alle' },
            ]}
            value={range}
            onChange={setRange}
          />
        </Piece>
        <Piece name="PeriodNav" use="einen Zeitraum vor und zurück (Berichte)">
          <PeriodNav
            label={period === 0 ? 'Diese Woche' : `Vor ${-period} ${period === -1 ? 'Woche' : 'Wochen'}`}
            onPrev={() => setPeriod((n) => n - 1)}
            onNext={() => setPeriod((n) => Math.min(0, n + 1))}
            nextDisabled={period === 0}
          />
        </Piece>
        <Piece name="Chart" use="uPlot mit ChartLegend: Werte des gewählten Tags, Reihen ein- und ausblenden">
          <Chart
            title="Beispiel: Gewicht der letzten Tage"
            xRange={DEMO_CHART.xRange}
            data={DEMO_CHART.data}
            series={DEMO_CHART.series}
            height={140}
          />
        </Piece>
        <Piece name='ChartLegend layout="inline"' use="Legende unter einem eigenen SVG-Diagramm">
          <ChartLegend
            layout="inline"
            items={[
              { key: 'w', swatch: 'dot', color: 'var(--muted-foreground)', label: 'Gewicht' },
              { key: 't', swatch: 'thickLine', color: `var(${TREND_COLOR})`, label: 'Trend' },
              { key: 'p', swatch: 'dash', color: `var(${FORECAST_COLOR})`, label: 'Prognose' },
              {
                key: 'b',
                swatch: 'band',
                color: `var(${FORECAST_COLOR})`,
                opacity: FORECAST_BAND_ALPHA,
                label: 'Spanne',
              },
              {
                key: 'r',
                swatch: 'region',
                color: 'var(--muted-foreground)',
                opacity: 0.3,
                label: 'Kreatin-Phase',
              },
              { key: 'f', swatch: 'point', color: 'var(--good)', label: 'im Budget' },
            ]}
          />
        </Piece>
        <Piece name='ChartLegend layout="table"' use="Werte eines Tags; mit onToggle 44-px-Knöpfe">
          <ChartLegend
            layout="table"
            title="Mi., 3. Dez. 2026"
            items={[
              { key: 'p', label: 'Protein', color: 'var(--protein)', value: '142 g' },
              { key: 'c', label: 'Kohlenhydrate', color: 'var(--carbs)', value: '201 g' },
              { key: 'f', label: 'Fett', color: 'var(--fat)', value: '68 g' },
            ].map((e) => ({
              ...e,
              swatch: 'line' as const,
              hidden: legendOff.includes(e.key),
              onToggle: () =>
                setLegendOff((off) =>
                  off.includes(e.key) ? off.filter((k) => k !== e.key) : [...off, e.key],
                ),
            }))}
          />
        </Piece>
        <Piece name='ChartLegend layout="rows"' use="eine Zeile je Eintrag, Wert rechts (Tag der Prognose)">
          <ChartLegend
            layout="rows"
            title="Mi., 3. Dez. 2026"
            items={[
              {
                key: 'l',
                swatch: 'thickLine',
                color: `var(${TREND_COLOR})`,
                label: 'Trend',
                value: '81,6 kg',
              },
              {
                key: 'w',
                swatch: 'dot',
                color: 'var(--muted-foreground)',
                label: 'Gewicht',
                value: '81,4 kg',
              },
              {
                key: 'p',
                swatch: 'band',
                color: `var(${FORECAST_COLOR})`,
                opacity: FORECAST_BAND_ALPHA,
                label: 'Spanne',
                value: '80,9 bis 81,7 kg',
              },
              { key: 'z', color: 'var(--good)', label: 'Zielgewicht', value: '76 kg' },
            ]}
          />
        </Piece>
        <Piece name="ChartFrame" use="der Rand um ein Diagramm in einer Karte">
          <ChartFrame>
            <svg viewBox="0 0 300 80" className="h-20 w-full text-primary" aria-hidden>
              <polyline
                points="0,60 50,52 100,55 150,40 200,42 250,30 300,24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
          </ChartFrame>
        </Piece>
        <Piece
          name="EmptyPlace"
          use="ein Zeitraum ohne Werte: der Hinweis steht im Platz des Diagramms, die Seite darunter bleibt stehen"
        >
          <EmptyPlace note="Keine Werte in diesem Zeitraum">
            <div className="h-20" />
          </EmptyPlace>
        </Piece>
        <Piece name="Scrubber" use="die Stelle einer Wiedergabe (Zeitraffer); nie eine Menge">
          <Scrubber
            label="Foto im Zeitraffer"
            valueText={`Foto ${frame + 1} von 6`}
            min={0}
            max={5}
            value={frame}
            onChange={setFrame}
          />
        </Piece>
        <Piece
          name="ChartSlider controls, ChartButton"
          use="eigenes SVG-Diagramm: das Diagramm wählt den Tag (Pfeiltasten), ein Foto darauf (controls) öffnet"
        >
          <ChartSlider
            label="Tag im Diagramm"
            min={0}
            max={6}
            now={chartDay}
            valueText={`Tag ${chartDay + 1} von 7`}
            width={300}
            height={72}
            className="max-w-full"
            controls={
              <ChartButton
                label="Foto vom 3.12. öffnen"
                className="group/thumb"
                onPress={() => notify.success('Foto öffnen')}
              >
                <rect x={128} y={5} width={44} height={44} rx={8} fill="var(--muted)" />
                {/* Its focus mark, as on the photo bar of the history view. */}
                <rect
                  x={125}
                  y={2}
                  width={50}
                  height={50}
                  rx={11}
                  fill="none"
                  stroke="var(--focus-ring)"
                  strokeWidth={3}
                  className="opacity-0 group-focus-visible/thumb:opacity-100"
                />
              </ChartButton>
            }
            onKeyDown={(e) => {
              const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
              if (!by) return;
              e.preventDefault();
              setChartDay((d) => Math.max(0, Math.min(6, d + by)));
            }}
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setChartDay(Math.max(0, Math.min(6, Math.round(((e.clientX - r.left) / r.width) * 6))));
            }}
          >
            <polyline
              points="10,60 57,52 103,55 150,40 197,42 243,30 290,24"
              fill="none"
              stroke="var(--primary)"
              strokeWidth={2}
            />
            <line
              x1={10 + chartDay * 46.7}
              x2={10 + chartDay * 46.7}
              y1={0}
              y2={72}
              stroke="var(--muted-foreground)"
            />
          </ChartSlider>
        </Piece>
        <Piece
          name="ChartMark"
          use="eine Marke im Diagramm, die man zieht oder mit den Pfeiltasten schiebt (A, B)"
        >
          <svg width={300} height={56} className="block max-w-full">
            <line x1={10} x2={290} y1={40} y2={40} stroke="var(--border)" strokeWidth={2} />
            <ChartMark
              label="Foto A"
              min={0}
              max={6}
              now={markDay}
              valueText={`Tag ${markDay + 1} von 7`}
              className="[&:focus-visible>circle]:stroke-focus-ring [&:focus-visible>circle]:stroke-4"
              onKeyDown={(e) => {
                const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
                if (!by) return;
                e.preventDefault();
                setMarkDay((d) => Math.max(0, Math.min(6, d + by)));
              }}
            >
              <rect x={22 + markDay * 42.7 - 22} y={0} width={44} height={56} fill="transparent" />
              <line
                x1={22 + markDay * 42.7}
                x2={22 + markDay * 42.7}
                y1={24}
                y2={56}
                stroke="var(--primary)"
                strokeWidth={2}
              />
              <circle
                cx={22 + markDay * 42.7}
                cy={13}
                r={11}
                fill="var(--primary)"
                stroke="var(--card)"
                strokeWidth={1.5}
              />
            </ChartMark>
          </svg>
        </Piece>
      </Section>

      <Section title="StepList">
        <StepList
          steps={[
            { title: 'Kurzbefehle öffnen' },
            {
              title: 'Aktion „URL abrufen“',
              detail: (
                <>
                  Methode <InlineCode>POST</InlineCode>
                </>
              ),
            },
          ]}
        />
      </Section>

      <Heading>AccessSetup</Heading>
      <AccessPieces />

      <Section title="Eingeklappter Assistent">
        <Piece name="AssistantTab" use="Lasche am Rand: Figur oder runder Knopf, mit wartenden Aufnahmen">
          <div className="flex gap-4">
            {(['left', 'right'] as const).flatMap((edge) =>
              (['card', 'red'] as const).map((tone) => (
                <div key={edge + tone} className="relative h-24 flex-1 overflow-hidden bg-background">
                  <AssistantTab edge={edge} tone={tone} waiting={edge === 'left' ? 2 : 0} />
                </div>
              )),
            )}
          </div>
        </Piece>
      </Section>

      <ListHeading>ListHeading über einer Liste</ListHeading>
      <Section title="Listen">
        <Piece name="ItemList, ItemRow" use="Zeile eines Datensatzes: nur Titel, Unterzeile, Badge">
          <ItemList onPage label="Beispiel Titel">
            <ItemRow
              title="Ladephase"
              subtitle="5. Dez. bis 11. Dez."
              badges={<Badge variant="secondary">geändert</Badge>}
            />
          </ItemList>
        </Piece>
        <Piece
          name="ItemRow to value"
          use="öffnet eine Seite, Wert mit Einheit rechts (RowArrow nur auf Mehr)"
        >
          <ItemList onPage label="Beispiel Wert">
            <ItemRow
              to={{ to: '/design' }}
              title="Skyr Natur"
              subtitle="150 g · Arla"
              badges={<Badge variant="secondary">3× eingetragen</Badge>}
              value={{ value: '98', unit: 'kcal' }}
            />
            <ItemRow
              onOpen={() => notify.success('Geöffnet')}
              title="Mo., 15.12."
              value={{ value: '84,20', unit: 'kg', delta: '−0,30' }}
            />
            <ItemRow
              onOpen={() => notify.success('Geöffnet')}
              title="So., 14.12."
              value={{ value: '84,50', unit: 'kg', sub: '07:12' }}
            />
          </ItemList>
        </Piece>
        <Piece name="ItemRow openIcon RowArrow" use="jede Zeile führt weiter (nur Mehr)">
          <ItemList onPage label="Beispiel Pfeil">
            <ItemRow
              to={{ to: '/design' }}
              leading={<IconWeight className="size-5 text-muted-foreground" aria-hidden />}
              title="Aussehen"
              openIcon={<RowArrow />}
            />
          </ItemList>
        </Piece>
        <Piece
          name="ItemRow leading · Suche, SavedPicture"
          use="ein gespeichertes Meal oder Training erkennt man an seinem Bild vorne (Foto oder Platzhalter), nie an einer Badge; angepinnt: PinMark"
        >
          <ItemList onPage label="Beispiel Suche">
            <ItemRow
              onOpen={() => notify.success('Beintag')}
              leading={<SavedPicture kind="training" photoId={null} alt="Training" />}
              pinned
              title="Beintag"
              subtitle={<UsageSubtitle count={12} parts={['Kniebeugen, Kreuzheben']} />}
              value={{ value: '412', unit: 'kcal', tone: 'exercise' }}
            />
            <ItemRow
              onOpen={() => notify.success('Oberkörper')}
              leading={<SavedPicture kind="meal" photoId={null} alt="Meal" />}
              title="Oberkörper"
              subtitle="Bankdrücken, Rudern"
              value={{ value: '305', unit: 'kcal', tone: 'exercise' }}
            />
          </ItemList>
        </Piece>
        <Piece
          name="UsageSubtitle"
          use="wie oft eingetragen: vorne in der Unterzeile der Suchlisten; Teile brechen nur zwischeneinander"
        >
          <ItemList onPage label="Beispiel Häufigkeit">
            <ItemRow
              onOpen={() => notify.success('Skyr Natur')}
              title="Skyr Natur mit extra viel Eiweiß und ohne Zuckerzusatz"
              subtitle={<UsageSubtitle count={14} parts={['Arla Foods Deutschland', '1 × Becher (450 g)']} />}
              value={{ value: '279', unit: 'kcal' }}
            />
            <ItemRow
              onOpen={() => notify.success('Radfahren')}
              title="Radfahren"
              subtitle={<UsageSubtitle count={3} parts={['moderat', '45 Min.']} />}
              value={{ value: '380', unit: 'kcal', tone: 'exercise' }}
            />
          </ItemList>
        </Piece>
        <Piece
          name="UsageMeta"
          use="wie oft eingetragen und wann zuletzt: oben auf „Meal eintragen“ und „Training eintragen“, als PageMeta"
        >
          <UsageMeta stats={{ count: 4, lastDate: '2026-12-18' }} today="2026-12-21" />
        </Piece>
        <Piece name="SavedSection" use="die gespeicherten Dinge unter „Eigene“: Anzahl, „Neues …“, Liste">
          <SavedSection
            title="Meals"
            count={0}
            storageKey="ft:design:savedSection"
            add={<DashedAddButton onClick={() => notify.success('Neues Meal')}>Neues Meal</DashedAddButton>}
          >
            <ItemList onPage label="Beispiel Abschnitt" empty="Noch keine Meals" />
          </SavedSection>
        </Piece>
        <Piece name="ItemRow select" use="Auswahl: Haken vor dem Bild, die Zeile schaltet, Wischen ruht">
          <div className="mb-2 flex justify-end">
            <Button
              variant="outline"
              size="sm"
              aria-pressed={selecting}
              onClick={() => {
                setSelecting(!selecting);
                setSelected([]);
              }}
            >
              {selecting ? 'Fertig' : 'Auswählen'}
            </Button>
          </div>
          <ItemList onPage label="Beispiel Auswahl">
            {['07:16 · Vorne', '07:17 · Seite'].map((r) => (
              <ItemRow
                key={r}
                to={{ to: '/design' }}
                leading={<MealPhoto alt="" className="h-16 w-12 rounded-md" />}
                title={r}
                subtitle="Gesichert"
                onPage
                onDelete={() => notify.undo(`„${r}“ gelöscht`, () => {})}
                select={{
                  active: selecting,
                  checked: selected.includes(r),
                  onCheck: (c) => setSelected((s) => (c ? [...s, r] : s.filter((x) => x !== r))),
                  label: `${r} auswählen`,
                }}
              />
            ))}
          </ItemList>
        </Piece>
        <Piece
          name="ItemRow leading onDelete, MealPhoto"
          use="mit Bild, nach links wischen löscht (mit Rückgängig)"
        >
          <ItemList onPage label="Beispiel Bild">
            {rows.map((r) => (
              <ItemRow
                key={r}
                leading={<MealPhoto alt="" className="size-12 rounded-md" />}
                title={r}
                subtitle="3 Zutaten · Joghurt, Beeren, Honig"
                value={{ value: '420', unit: 'kcal' }}
                trailing={
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label={`„${r}“ weglassen`}
                    onClick={() => dropRow(r)}
                  >
                    <IconRemove className="size-5" aria-hidden />
                  </Button>
                }
                onPage
                onDelete={() => dropRow(r)}
              />
            ))}
          </ItemList>
        </Piece>
        <Piece
          name="ItemRow trailing RowAction"
          use="ein Wort als Aktion am Zeilenende (40 px, Fläche 44 px)"
        >
          <ItemList onPage label="Beispiel Aktion">
            <ItemRow
              title="iPhone · Safari"
              subtitle="Zuletzt aktiv heute"
              trailing={<RowAction aria-label="„iPhone · Safari“ abmelden">Abmelden</RowAction>}
            />
            <ItemRow
              title="Mac · Chrome"
              badges={<Badge variant="muted">dieses Gerät</Badge>}
              subtitle="Zuletzt aktiv vor 2 Min."
            />
          </ItemList>
        </Piece>
        <Piece name="ItemRow lines, ItemList more" use="Protokollzeilen mit Icon je Ton, „Ältere laden“">
          <ItemList
            onPage
            label="Beispiel Protokoll"
            more={{ label: '12 ältere', onClick: () => notify.success('Geladen') }}
          >
            <ItemRow
              title="Heute, 07:12"
              subtitle="7 Tage · 1 geändert · 7 mit Strecke"
              lines={[{ text: 'Keine Strecke für den 14.12.', tone: 'warn' }]}
            />
            <ItemRow
              title="Gestern, 07:10"
              subtitle="nicht übernommen"
              lines={[{ text: 'Datum nicht lesbar', tone: 'error' }]}
            />
          </ItemList>
          <ItemList onPage empty="Keine Fehler aufgezeichnet" />
        </Piece>
        <Piece
          name="EditableNameList"
          use="Namen umbenennen, löschen, ergänzen (Posen): die Zeile öffnet „Umbenennen“ (Stift), rechts daneben der Papierkorb, nach links wischen löscht auch (mit Rückgängig)"
        >
          <div className="-mx-4 -mb-3">
            <EditableNameList
              noun="Pose"
              names={names}
              maxLength={30}
              empty="Keine Posen"
              onRename={async (i, name) => {
                if (names.some((n, j) => j !== i && n === name)) return `„${name}“ gibt es schon`;
                const before = names;
                setNames(names.map((n, j) => (j === i ? name : n)));
                return async () => setNames(before);
              }}
              onRemove={async (name) => {
                const before = names;
                setNames(names.filter((n) => n !== name));
                return async () => setNames(before);
              }}
              onAdd={async (name) => {
                if (names.includes(name)) return `„${name}“ gibt es schon`;
                setNames([...names, name]);
              }}
            />
          </div>
        </Piece>
        <Piece
          name="EditableNamesPage, EditableNameList fixed"
          use="die Liste der Seite Mahlzeiten-Namen: Standard-Namen mit Stift und grauem Schloss an der Stelle des Papierkorbs (kein Knopf, kein Wischen), eigene mit Stift und Papierkorb in denselben Spalten; Zurücksetzen darunter"
        >
          <div className="-mx-4 -mb-3">
            <EditableNameList
              noun="Name"
              addTitle="Neuer Name"
              names={[...standardNames, ...ownNames]}
              fixed={standardNames.length}
              maxLength={40}
              empty="Keine Namen"
              onRename={async (i, name) => {
                if (i < standardNames.length) {
                  const before = standardNames;
                  setStandardNames(standardNames.map((n, j) => (j === i ? name : n)));
                  return async () => setStandardNames(before);
                }
                const own = i - standardNames.length;
                const others = [...standardNames, ...ownNames.filter((_, j) => j !== own)];
                if (others.includes(name)) return `„${name}“ gibt es schon`;
                const before = ownNames;
                setOwnNames(ownNames.map((n, j) => (j === own ? name : n)));
                return async () => setOwnNames(before);
              }}
              onRemove={async (name) => {
                const before = ownNames;
                setOwnNames(ownNames.filter((n) => n !== name));
                return async () => setOwnNames(before);
              }}
              onAdd={async (name) => {
                if ([...standardNames, ...ownNames].includes(name)) return `„${name}“ gibt es schon`;
                setOwnNames([...ownNames, name]);
              }}
              reset={
                standardNames[1] === 'Mittagessen'
                  ? undefined
                  : {
                      label: 'Standard-Namen wiederherstellen',
                      onReset: () => setStandardNames(['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks']),
                    }
              }
            />
          </div>
        </Piece>
        <Piece
          name="GroupRow, GroupPart, GroupRowBody"
          use="eine Tagebuchzeile für zusammen Eingetragenes (Meal, Trainingspaket): der Name öffnet die Seite, nur „N Zutaten ⌄“ klappt die Teile auf; GroupRowBody statisch im Tagesbild"
        >
          <div className="-mx-4">
            <ul role="list" className="divide-y divide-border/70">
              <li>
                <GroupRow
                  id="design-group-meal"
                  to={{ to: '/design' }}
                  title="Bowl"
                  leading={<SavedPicture kind="meal" photoId={null} alt="" count={2} />}
                  pinned={demoPins.includes('Bowl')}
                  partsText="3 Zutaten"
                  partsNoun="Zutaten"
                  value={<NutrientSummary nutrients={DEMO_NUTRIENTS} />}
                  swipe={{
                    deleteLabel: 'Bowl löschen',
                    onDelete: () => notify.undo('„Bowl“ gelöscht', () => undefined),
                    onCopy: () => notifyCopied('Bowl'),
                    copyLabel: '„Bowl“ kopieren',
                    pin: demoPin('Bowl'),
                  }}
                >
                  {['Joghurt', 'Beeren'].map((n) => (
                    <GroupPart
                      key={n}
                      to={{ to: '/design' }}
                      swipe={{
                        deleteLabel: `${n} löschen`,
                        onDelete: () => notify.undo(`„${n}“ gelöscht`, () => undefined),
                        onCopy: () => notifyCopied(n),
                        copyLabel: `„${n}“ kopieren`,
                      }}
                    >
                      <RowTitle text={n} className="flex-1 font-medium" />
                      <span className="tabular">120</span>
                    </GroupPart>
                  ))}
                </GroupRow>
              </li>
              <li>
                <GroupRow
                  id="design-group-training"
                  to={{ to: '/design' }}
                  title="Push Day"
                  leading={<SavedPicture kind="training" photoId={null} alt="" />}
                  pinned={demoPins.includes('Push Day')}
                  partsText="2 Aktivitäten · 1 Std. 15 Min."
                  partsNoun="Aktivitäten"
                  value={<div className="tabular font-semibold text-exercise">+420</div>}
                  swipe={{
                    deleteLabel: 'Push Day löschen',
                    onDelete: () => notify.undo('„Push Day“ gelöscht', () => undefined),
                    onCopy: () => notifyCopied('Push Day'),
                    copyLabel: '„Push Day“ kopieren',
                    pin: demoPin('Push Day'),
                  }}
                >
                  {[
                    { n: 'Krafttraining', minutes: '60 Min.', kcal: '+340' },
                    { n: 'Dehnen', minutes: '15 Min.', kcal: '+80' },
                  ].map(({ n, minutes, kcal }) => (
                    <GroupPart
                      key={n}
                      to={{ to: '/design' }}
                      swipe={{
                        deleteLabel: `${n} löschen`,
                        onDelete: () => notify.undo(`„${n}“ gelöscht`, () => undefined),
                        onCopy: () => notifyCopied(n),
                        copyLabel: `„${n}“ kopieren`,
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <RowTitle text={n} className="font-medium" />
                        <span className="block text-xs text-muted-foreground">{minutes}</span>
                      </span>
                      <span className="tabular font-semibold text-exercise">{kcal}</span>
                    </GroupPart>
                  ))}
                </GroupRow>
              </li>
              <li>
                <div className="flex items-start gap-3 px-4 py-2">
                  <GroupRowBody
                    titleIcon={<MealGroupIcon fromPhoto={false} />}
                    title="Bowl"
                    still
                    parts={<div className="text-xs text-muted-foreground">3 Zutaten</div>}
                    value={<NutrientSummary nutrients={DEMO_NUTRIENTS} />}
                  />
                </div>
              </li>
            </ul>
          </div>
        </Piece>
        <Piece
          name="SuggestionRow, SuggestionTile"
          use="Vorschläge, die ein Tipp einträgt (Zuletzt); mit Foto: SavedPicture tile vorne, ohne Foto kein Platzhalter"
        >
          <SuggestionRow caption="Zuletzt" label="Zuletzt in Frühstück">
            <li className="shrink-0">
              <SuggestionTile
                title="Wie gestern"
                detail="Frühstück 07:30 · 520 kcal"
                icon={<IconHistory className="size-4 shrink-0" aria-hidden />}
                onClick={() => notify.success('Eingetragen')}
              />
            </li>
            <li className="shrink-0">
              <SuggestionTile
                title="Banane"
                detail="1 Stück · 105 kcal"
                onClick={() => notify.success('Eingetragen')}
              />
            </li>
            <li className="shrink-0">
              <SuggestionTile
                title="Quark-Bowl mit Beeren und Honig"
                detail="4 Zutaten · 430 kcal"
                picture={<SavedPicture kind="meal" size="tile" photoId={null} src={DEMO_PHOTO} alt="" />}
                onClick={() => notify.success('Eingetragen')}
              />
            </li>
          </SuggestionRow>
          <SuggestionRow caption="Zuletzt" label="Zuletzt und häufig eingetragene Trainings">
            <li className="shrink-0">
              <SuggestionTile
                title="Beintag"
                detail="2 Aktivitäten · 60 min"
                icon={<IconPinned className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                picture={<SavedPicture kind="training" size="tile" photoId={null} src={DEMO_PHOTO} alt="" />}
                onClick={() => notify.success('Eingetragen')}
              />
            </li>
            <li className="shrink-0">
              <SuggestionTile
                title="Laufen"
                detail="30 min · mittel"
                pressed
                icon={<IconCheck className="size-4 shrink-0 text-exercise" aria-hidden />}
                picture={<SavedPicture kind="training" size="tile" photoId={null} src={DEMO_PHOTO} alt="" />}
                onClick={() => notify.success('Eingetragen')}
              />
            </li>
          </SuggestionRow>
        </Piece>
        <Piece name="liftedRowClass" use="eine Zeile, die gerade in eine andere Reihenfolge gezogen wird">
          <div className="-mx-4">
            <RowButton className={liftedRowClass}>
              <RowTitle text="Kniebeugen" className="flex-1 font-medium" />
              <span className="tabular text-sm text-exercise-text">+240</span>
            </RowButton>
          </div>
        </Piece>
        <Piece
          name="RowIcon"
          use="runde Marke vor einer Zeile, die kein Essen ist (Schritte, Bolus); filled: Haken"
        >
          <div className="flex items-center gap-3">
            <RowIcon tone="exercise" icon={<IconSteps aria-hidden />} />
            <RowIcon tone="bolus" icon={<IconBolus aria-hidden />} />
            <RowIcon tone="bolus" filled icon={<IconCheck aria-hidden />} label="Essbeginn" />
          </div>
        </Piece>
        <Piece
          name="IngredientCard, NutrientsDisclosure"
          use="eine Zutat im Editor (Meal, Gruppe, KI-Prüfung): badge, roter Papierkorb, Nährwerte zugeklappt; der Kopf wischt wie jede Zeile"
        >
          <div className="-mx-4 -mb-4">
            <IngredientCard
              name="Basmatireis, gekocht"
              kcal={195}
              onRemove={() => notify.success('Entfernt')}
              onCopy={() => notifyCopied('Basmatireis, gekocht')}
              pin={demoPin('Basmatireis, gekocht')}
              pinned={demoPins.includes('Basmatireis, gekocht')}
              badge={<Badge variant="warn">KI: unsicher</Badge>}
            >
              <p className="text-sm text-muted-foreground">Reis, gekocht · 130 kcal/100 g</p>
              <NutrientsDisclosure
                title="150 g"
                nutrients={DEMO_NUTRIENTS}
                targets={DEMO_TARGETS}
                open={ingredientOpen}
                onOpenChange={setIngredientOpen}
              />
            </IngredientCard>
          </div>
        </Piece>
        <Piece
          name="TrainingRow"
          use="eine Aktivität: aufklappbar, roter Papierkorb mit Rückgängig, auch beim Eintragen"
        >
          <div className="-mx-4">
            <TrainingRow
              title="Kniebeugen"
              detail="30 Min. · intensiv"
              kcal={240}
              open={activityOpen}
              onToggle={() => setActivityOpen(!activityOpen)}
              onRemove={() => notify.undo('„Kniebeugen“ entfernt', () => {})}
            >
              <DurationField value={minutes} onCommit={setMinutes} />
            </TrainingRow>
          </div>
        </Piece>
      </Section>

      <Section title="Fotos">
        <Piece name="PhotoStrip" use="die Fotos einer Analyse: eins groß, darunter alle mit X und „+“">
          <PhotoStrip
            photos={strip.map((key, i) => ({
              key,
              blob: null,
              removable: true,
              badge: i === 2 ? 'Neu' : undefined,
            }))}
            alt="Mahlzeit"
            max={4}
            addLabel="Foto hinzufügen"
            onAdd={() => setStrip((s) => [...s, `p${s.length}`])}
            onRemove={(key) => setStrip((s) => s.filter((k) => k !== key))}
          />
        </Piece>
        <Piece name="PhotoButton" use="ein Foto, das man antippt (Großansicht, Wahl eines Fotos)">
          <div className="flex gap-2">
            {[0, 1, 2].map((i) => (
              <PhotoButton
                key={i}
                aria-label={`Foto ${i + 1}`}
                state="pressed"
                selected={photo === i}
                onClick={() => setPhoto(i)}
              >
                <span className="grid h-16 w-12 place-items-center bg-muted">
                  <TeufelIcon name="daemonenschaedel-1" className="size-8 text-muted-foreground" />
                </span>
              </PhotoButton>
            ))}
          </div>
        </Piece>
        <Piece
          name="CameraControls, ShutterButton, on-photo, FileInput"
          use="Leiste unter dem Kamerabild: Mediathek, Auslöser, Licht; verstecktes Dateifeld"
        >
          <div className="relative h-36 rounded-lg bg-photo-bg">
            <PhotoBadge className="absolute top-3 left-1/2 -translate-x-1/2">
              <IconCheck className="text-good-text" aria-hidden /> Barcode 4012345678901 erkannt
            </PhotoBadge>
            <CameraControls
              left={
                <Button
                  variant="on-photo"
                  size="icon-lg"
                  aria-label="Aus der Mediathek wählen"
                  onClick={() => files.current?.click()}
                >
                  <IconLibrary className="size-6" aria-hidden />
                </Button>
              }
              shutter={<ShutterButton label="Foto aufnehmen" onClick={() => notify.success('Foto')} />}
              right={<TorchButton torch={{ on: torch, toggle: () => setTorch(!torch) }} />}
            />
            <FileInput
              ref={files}
              accept="image/*"
              onFiles={(f) => notify.success(`${f.length} Foto gewählt`)}
            />
          </div>
        </Piece>
        <Piece name="MealPhoto, PhotoCount" use="Foto einer Zeile; die Zahl der Fotos ab zwei in der Ecke">
          <div className="flex gap-4">
            <MealPhoto alt="" className="size-12 rounded-md" />
            <span className="relative">
              <MealPhoto alt="" className="size-12 rounded-md" />
              <PhotoCount count={3} />
            </span>
          </div>
        </Piece>
        <Piece name='PhotoStrip tone="onPhoto", PhotoBadge' use="die aufgenommenen Fotos über dem Kamerabild">
          <div className="rounded-lg bg-photo-bg px-4 pb-4">
            <PhotoStrip
              tone="onPhoto"
              photos={strip.map((key, i) => ({ key, blob: null, badge: i === 0 ? 'Neu' : undefined }))}
              alt=""
              max={4}
              onRemove={(key) => setStrip((s) => s.filter((k) => k !== key))}
            />
          </div>
        </Piece>
        <Piece
          name='Button variant="on-photo", on-photo-destructive'
          use="Aktionen auf einem Foto (Meal-Foto ändern, entfernen; icon-xl die Pfeile der Großansicht; on-photo-destructive der rote Papierkorb der Großansicht)"
        >
          <div className="flex justify-end gap-2 rounded-lg bg-photo-surface p-4">
            <Button
              variant="on-photo-destructive"
              size="icon"
              aria-label="Löschen"
              onClick={() => notify.success('Löschen')}
            >
              <IconDelete className="size-5" aria-hidden />
            </Button>
            <Button variant="on-photo" size="sm" onClick={() => notify.success('Ändern')}>
              Ändern
            </Button>
            <Button variant="on-photo" size="icon-sm" aria-label="Foto entfernen">
              <IconRemove aria-hidden />
            </Button>
            <Button variant="on-photo" size="icon-xl" aria-label="Nächstes Foto">
              <IconForward className="size-6" aria-hidden />
            </Button>
          </div>
        </Piece>
        <Piece
          name="PhotoTile"
          use="ein Foto mit bis zu zwei Zeilen, die ganze Kachel tippbar (76 oder füllend)"
        >
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
            <PhotoTile
              width={76}
              onClick={() => notify.success('Foto öffnen')}
              aria-label="Foto vom 3.12. öffnen"
              image={<span className="block size-full bg-muted" />}
              lines={['3.12. · 2', '81,4 kg']}
            />
            <ul className="grid grid-cols-2 gap-3">
              {['Vorne', 'Seite'].map((pose) => (
                <li key={pose}>
                  <PhotoTile
                    width="fill"
                    onClick={() => notify.success(pose)}
                    aria-label={`Foto ${pose} öffnen`}
                    image={<span className="block size-full bg-muted" />}
                    lines={[
                      <span key="a" className="flex justify-between gap-1">
                        <span>3.12. 07:30</span>
                        <span className="font-semibold">81,4 kg</span>
                      </span>,
                      pose,
                    ]}
                  />
                </li>
              ))}
            </ul>
          </div>
        </Piece>
        <Piece name="InlineTarget onPhoto" use="ein Wert, der etwas öffnet, auf der dunklen Großansicht">
          <div className="rounded-lg bg-photo-surface p-4 text-on-photo">
            <InlineTarget onPhoto className="font-semibold" onClick={() => notify.success('Tag und Uhrzeit')}>
              Mi. 3.12.2026
            </InlineTarget>
          </div>
        </Piece>
        <Piece
          name="PhotoCompare"
          use="zwei Fotos übereinander mit Trenner (Vergleich der Großansicht); Pfeiltasten, Pos1, Ende"
        >
          <div className="w-40">
            <PhotoCompare
              at={compareAt}
              onChange={setCompareAt}
              label="Trenner zwischen A und B"
              first={<span className="absolute inset-0 bg-muted" />}
              second={<span className="block size-full bg-photo-surface" />}
            >
              <PhotoBadge className="absolute top-2 left-2">A</PhotoBadge>
              <PhotoBadge className="absolute top-2 right-2">B</PhotoBadge>
            </PhotoCompare>
          </div>
        </Piece>
        <Piece name="CameraUnavailable" use="statt des Kamerabilds, wenn es keins gibt: Grund und Kacheln">
          <CameraUnavailable
            error="no-camera"
            onCameraApp={() => notify.success('Kamera-App')}
            onLibrary={() => notify.success('Mediathek')}
          />
        </Piece>
      </Section>

      <Section title="Zahlen">
        <Piece
          name="StatGrid, Stat"
          use="eine Reihe Kennzahlen: Beschriftung oben, Zahl 20 px, Einheit klein, sub eine Zeile oder eine Liste"
        >
          <StatGrid columns={3}>
            <Stat label="Ø kcal" value={fmt0(1984)} sub="Budget Ø 2.100" />
            <Stat label="Ø Protein" value="142" unit="g" sub="Ziel 150 g" />
            <Stat
              label="Pro Woche"
              value="−0,42"
              unit="kg"
              sub={['letzte 30 Tage', 'ohne Kreatin-Phase']}
              tone="good"
            />
          </StatGrid>
        </Piece>
        <Piece name='Stat size="lg" align="start"' use="die eine große Zahl einer Seite (Bedarf)">
          <StatGrid columns={2} className="grid-cols-[auto_auto] justify-between">
            <Stat
              size="lg"
              align="start"
              label={
                <span className="flex min-h-6 items-center gap-1.5">
                  Gemessen <Badge variant="secondary">gilt</Badge>
                </span>
              }
              value={
                <>
                  {fmt0(2380)}
                  <span className="text-stat font-semibold text-muted-foreground">{' ±\u00a060'}</span>
                </>
              }
              unit="kcal"
              sub={['aus deinen Daten', 'ohne Training']}
            />
            <Stat
              align="start"
              label={<span className="flex min-h-6 items-center">Formel</span>}
              value={<span className="text-muted-foreground">{fmt0(2290)}</span>}
              unit="kcal"
              sub={['geschätzt nach Profil', 'ohne Training']}
            />
          </StatGrid>
        </Piece>
        <Piece name='Stat size="xl"' use="die Zahl, um die es im Dialog geht (Gewicht)">
          <StatGrid columns={2}>
            <Stat size="xl" align="start" label="Gewicht" value="82,40" unit="kg" />
          </StatGrid>
        </Piece>
        <Piece name="KeyValueList" use="Beschriftung links, Wert rechts: Zeilen 48 px randlos in der Karte">
          <div className="-mx-4">
            <KeyValueList>
              <KeyValueRow
                label="E-Mail"
                value={<span className="wrap-anywhere">vorname.nachname@example.org</span>}
              />
              <KeyValueRow label="Konto seit" value="3. Okt. 2026" />
              <KeyValueRow
                label="Zuletzt empfangen"
                value="heute, 07:12"
                trailing={
                  <Button variant="ghost" size="icon" aria-label="Schritte abrufen">
                    <IconRefresh aria-hidden />
                  </Button>
                }
              />
            </KeyValueList>
          </div>
        </Piece>
        <Piece
          name="KeyValueList dense, KeyValueRow strong"
          use="eine Rechnung im Karteninhalt; die letzte Zeile ist das Ergebnis"
        >
          <KeyValueList dense>
            <KeyValueRow label="Ziel" value={fmt0(2100)} />
            <KeyValueRow label="Essen" value={`− ${fmt0(1240)}`} />
            <KeyValueRow label="Training" value="+ 0" tone="muted" />
            <KeyValueRow label="Übrig" value={fmt0(860)} strong />
          </KeyValueList>
        </Piece>
        <Piece name='KeyValueList size="xs"' use="Nährstofftabellen (12 px, feine Linien)">
          <KeyValueList size="xs">
            <KeyValueRow label="Vitamin C" value="12 mg" />
            <KeyValueRow label="Magnesium" value="84 mg" />
          </KeyValueList>
        </Piece>
        <Piece name="KeyValueList onPhoto" use="auf der dunklen Großansicht eines Fotos">
          <div className="rounded-md bg-photo-bg p-4">
            <KeyValueList dense onPhoto>
              <KeyValueRow label="Uhrzeit" value="07:16" />
              <KeyValueRow label="Gewicht" value="82,40 kg" />
            </KeyValueList>
          </div>
        </Piece>
        <Piece name="CalorieRing" use="Kalorien des Tags gegen das Budget (Tagebuch); darüber dunkelrot">
          <div className="flex gap-4">
            <CalorieRing eaten={1240} budget={2100} over={false} size={120} />
            <CalorieRing eaten={2500} budget={2100} over size={120} />
          </div>
        </Piece>
        <Piece
          name="NutrientBreakdown"
          use="die eine Nährwertübersicht: kcal (Tipp: Anteil am Budget), Energieanteile, Makros, weitere Nährstoffe"
        >
          <NutrientBreakdown nutrients={DEMO_NUTRIENTS} targets={DEMO_TARGETS} />
        </Piece>
        <Piece
          name="NutrientEditor"
          use="Nährwerte eines eigenen Lebensmittels als Felder; kcal folgen den Makros, bis man sie überschreibt"
        >
          <NutrientEditor
            idPrefix="design-nf"
            state={nutrientForm}
            onChange={(code, v) => setNutrientForm((f) => setField(f, code, v))}
            onResetKcal={() => setNutrientForm((f) => resetKcal(f))}
            targets={DEMO_TARGETS}
          />
        </Piece>
        <Piece name="MacroBars, TargetBar" use="Fortschritt zu einem Ziel; variant min für Mindestwerte">
          <div className="grid gap-4">
            <MacroBars
              macros={[
                { key: 'protein', label: 'Protein', value: 128, target: 150 },
                { key: 'carbs', label: 'Kohlenhydrate', value: 260, target: 220 },
                { key: 'fat', label: 'Fett', value: 60, target: 70 },
              ]}
            />
            <TargetBar variant="min" value={9} target={14} color="bg-foreground/40" label="Ballaststoffe" />
          </div>
        </Piece>
      </Section>

      <Section title="Seite">
        <Piece name="PageMeta" use="graue Zeile über dem Inhalt: der Tag eines Formulars, ein Stand, Badges">
          <PageMeta badges={<Badge variant="exercise">23× eingetragen</Badge>}>
            Zuletzt 45 Min. mittel
          </PageMeta>
        </Piece>
        <Piece name="DayNote" use="der Tag, für den ein Formular einträgt, wenn es nicht heute ist">
          <DayNote date="2026-12-01" />
        </Piece>
        <Piece
          name="HeaderMealPicker"
          use="die Mahlzeit, in die eine Seite einträgt, am rechten Ende der Kopfzeile"
        >
          <div className="flex justify-end">
            <HeaderMealPicker
              date="2026-12-01"
              meal={0}
              dm="new"
              onChange={() => notify.success('Mahlzeit gewählt')}
            />
          </div>
        </Piece>
        <Piece name="Stepper" use="Schritt eines Ablaufs (Onboarding)">
          <Stepper steps={['Profil', 'Alltag', 'Ziel', 'Makros']} current={1} />
        </Piece>
        <Piece
          name="RecordTitle"
          use="Titel jeder Datensatzseite auf dem Seitengrund: Name 20 px, bricht um, graue Zeile darunter"
        >
          <RecordTitle
            name="Haferflocken, Vollkorn, kernig mit extra Ballaststoffen"
            detail="Kölln"
            source={<Badge variant="secondary">Open Food Facts</Badge>}
          />
        </Piece>
        <Piece name="Footnote" use="graue 12-px-Zeile über die Daten: Quelle, Modell, Stand; busy dreht">
          <div className="grid gap-2">
            <Footnote>
              Quelle: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0
            </Footnote>
            <Footnote icon={<IconOnline aria-hidden />}>Markenprodukte: Open Food Facts</Footnote>
            <Footnote busy>Suche Produkt</Footnote>
          </div>
        </Piece>
      </Section>

      <Section title="App-Rahmen">
        <Piece name="TabBar" use="die Leiste unten auf den Tab-Seiten; „+“ öffnet das AddSheet">
          {/* A transformed box holds the fixed bar in place here. */}
          <div className="relative h-[calc(var(--tabbar-h)+var(--safe-bottom))] transform-gpu overflow-hidden rounded-md">
            <TabBar />
          </div>
        </Piece>
        <Piece name="AddSheet" use="das Menü „Eintragen“: Gewicht, Essen, Training (useAddSheet)">
          <Button variant="outline" onClick={() => addSheet.open({ date })}>
            Eintragen-Menü öffnen
          </Button>
        </Piece>
        <Piece name="SyncIndicator" use="die Wolke im Kopf des Tagebuchs: Stand, ein Tipp synchronisiert">
          <div className="flex justify-end">
            <SyncIndicator />
          </div>
        </Piece>
        <Piece
          name="FullscreenOverlay"
          use="Vollbild über der Seite (Barcode, Etikett, weitere Fotos); X, Fußzeile"
        >
          <Button variant="outline" onClick={() => setFullscreen(true)}>
            Vollbild-Layer öffnen
          </Button>
        </Piece>
        <Piece
          name="UsernameHint"
          use="das unsichtbare E-Mail-Feld eines Passwortformulars (Passwortmanager)"
        >
          <UsernameHint email="ich@example.com" />
          <TextField
            label="Neues Passwort"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
          />
        </Piece>
      </Section>

      <Section title="Menüs">
        <Piece
          name="HeadMenu"
          use="das eine ⋯ eines Kopfes ab zwei Aktionen: feste Reihenfolge, Löschen rot zuletzt, Anpinnen als Eintrag, die Zwischenablage als Gruppe nach den Einträgen"
        >
          <div className="flex items-center gap-1">
            <HeadMenu
              label="Aktionen für den Tag"
              group={{
                overline: 'Kopiert',
                title: 'Quark-Bowl',
                subtitle: '420 kcal · 3 Zutaten',
                items: [
                  {
                    kind: 'destructive',
                    label: 'Zwischenablage leeren',
                    icon: IconClipboardClear,
                    onSelect: () => notify.undo('Zwischenablage geleert', () => {}),
                  },
                  {
                    kind: 'save',
                    save: {
                      thing: 'Meal',
                      defaultName: 'Quark-Bowl',
                      onSaveNew: (name) => void notify.success(`„${name}“ gespeichert`),
                    },
                  },
                ],
              }}
              items={[
                {
                  kind: 'view',
                  label: 'Tag teilen',
                  icon: IconShare,
                  onSelect: () => notify.success('Teilen'),
                },
              ]}
            />
            <HeadMenu
              label="Aktionen für Haferflocken"
              items={[
                {
                  kind: 'destructive',
                  label: 'Eintrag löschen',
                  onSelect: () => notify.undo('„Haferflocken“ gelöscht', () => {}),
                },
                { kind: 'pin', pin: demoPin('Haferflocken') },
                { kind: 'edit', label: 'Bearbeiten', onSelect: () => notify.success('Bearbeiten') },
                // The save rule: attached and different, "„…“ aktualisieren" at once and "Als neues Meal speichern".
                {
                  kind: 'save',
                  save: {
                    thing: 'Meal',
                    saved: { name: 'Frühstück' },
                    defaultName: 'Frühstück',
                    onUpdate: () => void notify.undo('„Frühstück“ geändert', () => {}),
                    onSaveNew: (name) => void notify.success(`„${name}“ gespeichert`),
                  },
                },
                {
                  kind: 'restore',
                  label: 'Wiederherstellen',
                  onSelect: () => notify.undo('Zutaten wiederhergestellt', () => {}),
                },
                { kind: 'refresh', label: 'Neu analysieren', onSelect: () => notify.success('Analysiert') },
              ]}
            />
            {/* An item runs for a while and the page goes on: the ⋯ is the spinner. */}
            <HeadMenu
              label="Aktionen für die Liste"
              working
              items={[
                { kind: 'ai', label: 'Mit KI gruppieren und sortieren', disabled: true, note: 'Läuft' },
                {
                  kind: 'view',
                  label: 'Auswählen',
                  icon: IconSelect,
                  onSelect: () => notify.success('Auswählen'),
                },
              ]}
            />
            {/* A selection: `ai` waits and says why (`note`), `arrange` groups, the X ends it (no action of its own). */}
            <div className="head-icons ml-auto" data-head-cluster="">
              <HeadMenu
                label="Aktionen für die Auswahl"
                size="page"
                items={[
                  { kind: 'ai', label: 'Mit KI gruppieren und sortieren', disabled: true, note: 'Offline' },
                  { kind: 'arrange', label: 'Gruppieren', onSelect: () => notify.success('Gruppieren') },
                ]}
              />
              <SelectionClose onClose={() => notify.success('Auswahl beendet')} />
            </div>
          </div>
        </Piece>
        <Piece
          name="UndoButton"
          use="Seitenkopf ohne Meldungen: nimmt das Letzte sofort zurück, links vom ⋯; grau, wenn es nichts gibt"
        >
          <div className="flex flex-wrap gap-6">
            {[TAKEN_BACK, null].map((last) => (
              <div key={last?.label ?? ''} className="head-icons" data-head-cluster="">
                <UndoButton last={last} onUndo={TAKEN_BACK.undo} />
                <HeadMenu
                  label="Aktionen für die Seite"
                  size="page"
                  items={[
                    {
                      kind: 'view',
                      label: 'Auswählen',
                      icon: IconSelect,
                      onSelect: () => notify.success('Auswählen'),
                    },
                  ]}
                />
              </div>
            ))}
          </div>
        </Piece>
        <Piece
          name="SelectionActions"
          use="Fuß der Seite, solange ausgewählt wird: „Löschen“ und die Hauptaktion daneben, gesperrt ohne Auswahl"
        >
          <SelectionActions
            disabled={false}
            onDelete={() => notify.undo('2 Einträge gelöscht', () => {})}
            main={{ label: 'Abhaken', onSelect: () => notify.undo('2 Einträge abgehakt', () => {}) }}
          />
        </Piece>
        <Piece
          name="DropdownMenu"
          use="Aktionen hinter ⋯ und Wahl aus einer Liste; eine Breite, Zeilen 44 px, Kopf mit overline und subtitle"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Zwischenablage">
                  <IconMore aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel overline="Kopiert" subtitle="420 kcal · 3 Zutaten">
                  Quark-Bowl
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => notify.success('Gespeichert')}>
                  <IconSaveForReuse aria-hidden /> Als Meal speichern
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => notify.success('Geleert')}>
                  <IconClipboardClear aria-hidden /> Zwischenablage leeren
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => notify.success('Gelöscht')}>
                  <IconDelete aria-hidden /> Mahlzeit löschen
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </Piece>
        <Piece
          name="MealNameItems"
          use="die Namen einer Mahlzeit: Standardnamen, eigene Namen, Eigener Name; im Namens-Menü und als neue Mahlzeit im Ziel-Menü"
        >
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <InlineTarget className="mx-0 font-semibold" aria-label={`${mealName}, Name ändern`}>
                  {mealName}
                </InlineTarget>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <MealNameItems
                  checked={mealName}
                  onPick={setMealName}
                  onOwnName={() => notify.success('Eigener Name')}
                />
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" aria-label="Mahlzeit wählen">
                  {MEALS_OF_DAY.find((m) => m.id === mealOfDay)?.name ?? mealOfDay}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {MEALS_OF_DAY.map((m) => (
                  <DropdownMenuCheckboxItem
                    key={m.id}
                    checked={m.id === mealOfDay}
                    onSelect={() => setMealOfDay(m.id)}
                  >
                    <span className="min-w-0 flex-1 truncate">{m.name}</span>
                    <span className="tabular shrink-0 text-xs text-muted-foreground">{m.time}</span>
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <MealNameItems
                  adds
                  checked={mealOfDay}
                  hide={MEALS_OF_DAY.map((m) => m.name)}
                  onPick={setMealOfDay}
                  onOwnName={() => notify.success('Eigener Name')}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </Piece>
      </Section>

      <Section title="Callout">
        <SectionBody className="gap-2">
          <Callout>Kein Produkt zu diesem Barcode</Callout>
          <Callout
            tone="warn"
            actions={
              <Button size="sm" variant="outline">
                Neu laden
              </Button>
            }
          >
            Inzwischen geändert
          </Callout>
          <Callout tone="error">E-Mail oder Passwort falsch</Callout>
          <Callout tone="error" onClose={() => {}}>
            Das Sortieren hat zu lange gedauert und wurde abgebrochen
          </Callout>
          <Callout title="Icon auf dem Home-Bildschirm">
            iOS übernimmt das Icon einmal beim Hinzufügen zum Home-Bildschirm.
          </Callout>
        </SectionBody>
        <Piece
          name="ConflictBanner"
          use="ein Editor, dessen Datensatz sich inzwischen geändert hat (anderes Gerät, „Rückgängig“)"
        >
          {conflict ? (
            <ConflictBanner onReload={() => setConflict(false)} onKeep={() => setConflict(false)} />
          ) : (
            <TextLink onClick={() => setConflict(true)}>Wieder zeigen</TextLink>
          )}
        </Piece>
        <Piece
          name="Banner, BannerPlace"
          use="ein Hinweis über jeder Seite (Update, Installieren); eine Warnung ist ein Callout warn in BannerPlace"
        >
          <div className="grid gap-3">
            {banner ? (
              <Banner onClose={() => setBanner(false)}>Eine neue Version ist da.</Banner>
            ) : (
              <TextLink onClick={() => setBanner(true)}>Wieder zeigen</TextLink>
            )}
            <BannerPlace>
              <Callout tone="warn">Deine Sitzung ist abgelaufen</Callout>
            </BannerPlace>
          </div>
        </Piece>
      </Section>

      <Section title="Button">
        {/* Rows 12 px apart: the hit areas of a small button reach 7 px above and below it. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 px-4 pb-4">
          <Button>Standard</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="destructive-outline">Konto löschen</Button>
          <Button variant="ghost-destructive" size="sm">
            Alle löschen
          </Button>
          <Button size="sm">Klein</Button>
          <Button size="lg">Groß</Button>
          <Button disabled>Deaktiviert</Button>
        </div>
        <Piece name='Button size="field"' use="so hoch wie das Feld daneben (44 px; Barcode von Hand)">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField label="Barcode" inputMode="numeric" value={text} onChange={setText} />
            </div>
            <Button size="field">Suchen</Button>
          </div>
        </Piece>
        <Piece name="Kopfzeile" use="Icons in der Kopfzeile sind 24 px (Page actions)">
          <div className="flex items-center justify-end gap-1.5 [&_svg]:size-6">
            <Button variant="ghost" size="icon" aria-label="Zur Wiederverwendung speichern">
              <IconSaveForReuse />
            </Button>
            <Button variant="ghost" size="icon" aria-label="„Overnight Oats“ aktualisieren">
              <IconSaved />
            </Button>
            <Button variant="ghost-destructive" size="icon" aria-label="Löschen">
              <IconDelete />
            </Button>
          </div>
        </Piece>
      </Section>

      <Section title="ActionTile">
        <Piece
          name="ActionTile"
          use="große Kachel mit Icon (Plus-Blatt, Meal-Foto); tone primary der Hauptweg"
        >
          <div className="grid grid-cols-3 gap-3">
            <ActionTile square icon={<IconWeight aria-hidden />} label="Gewicht eintragen" />
            <ActionTile square tone="primary" icon={<IconFood aria-hidden />} label="Essen eintragen" />
            <ActionTile square icon={<IconTraining aria-hidden />} label="Training eintragen" />
          </div>
        </Piece>
        <Piece name="ActionTile · zwei" use="zwei Wege nebeneinander (Foto aufnehmen, Aus Mediathek)">
          <div className="grid grid-cols-2 gap-3">
            <ActionTile icon={<IconCamera aria-hidden />} label="Foto aufnehmen" />
            <ActionTile icon={<IconLibrary aria-hidden />} label="Aus Mediathek" />
          </div>
        </Piece>
        <Piece
          name='ActionTile orientation="horizontal"'
          use="ein Weg mit einer Zeile dazu (Etikett fotografieren)"
        >
          <ActionTile
            orientation="horizontal"
            icon={<IconLabel aria-hidden />}
            label="Etikett fotografieren"
            detail="Name, Barcode und Nährwerte per KI ausfüllen"
          />
        </Piece>
      </Section>

      <Section title="CardActions">
        <SectionBody>
          <p className="text-sm text-muted-foreground">Knöpfe einer Karte untereinander, volle Breite</p>
        </SectionBody>
        <CardActions>
          <Button variant="outline">Abmelden</Button>
          <Button variant="destructive-outline">Abmelden und Daten von diesem Gerät löschen</Button>
          <Button variant="destructive-outline">Konto und alle Daten endgültig löschen</Button>
        </CardActions>
      </Section>

      <Section title="Dialoge und Toasts">
        <Piece name="Dialog" use="Formular: Abbrechen und die Aktion, kein X">
          <Button variant="outline" onClick={() => setDialog('form')}>
            Uhrzeit ändern
          </Button>
        </Piece>
        <Piece
          name="DialogHeader action"
          use="Datensatz im Dialog: roter Papierkorb oben rechts, sofort mit Rückgängig"
        >
          <Button variant="outline" onClick={() => setDialog('record')}>
            Gewicht bearbeiten
          </Button>
        </Piece>
        <Piece name="NameDialog / NameField" use="ein Name vor dem Speichern zur Wiederverwendung">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDialog('name')}>
              Eigener Name
            </Button>
            <Button variant="outline" onClick={() => setDialog('nameRefused')}>
              Abgelehnter Name
            </Button>
          </div>
        </Piece>
        <Piece name="ReanalyzeDialog" use="Neu analysieren? mit Folge und optionalem Hinweis">
          <Button variant="outline" onClick={() => setDialog('reanalyze')}>
            Neu analysieren
          </Button>
        </Piece>
        <Piece
          name="DiscardDialog canSave logging"
          use="ungespeicherte Änderungen beim Verlassen; mit einem abgelehnten Wert ohne Speichern"
        >
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDialog('discard')}>
              Editor verlassen
            </Button>
            <Button variant="outline" onClick={() => setDialog('discardInvalid')}>
              Mit Fehler verlassen
            </Button>
            <Button variant="outline" onClick={() => setDialog('discardLog')}>
              Eintragen verlassen
            </Button>
          </div>
        </Piece>
        <Piece name="ConfirmDialog" use="Rückfrage nur, wenn es kein Zurück gibt">
          <Button variant="outline" onClick={() => setDialog('confirm')}>
            Endgültig löschen
          </Button>
        </Piece>
        <Piece name="notify" use="undo: 10 s mit Rückgängig · success · error">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => notify.undo('„Frontal“ gelöscht', () => {})}>
              undo
            </Button>
            <Button variant="outline" onClick={() => notify.success('Ziele gespeichert')}>
              success
            </Button>
            <Button variant="outline" onClick={() => notify.error('Hochladen nicht möglich')}>
              error
            </Button>
          </div>
        </Piece>
      </Section>

      <Heading>Tokens</Heading>

      <Section title="Schrift">
        <div className="grid gap-3 px-4 pb-4">
          {TEXT_SIZES.map(([name, use, cls, figure]) => (
            <div key={name} className="flex items-baseline justify-between gap-3">
              <span className={`shrink-0 whitespace-nowrap ${cls}`}>{figure ? '2 380' : name}</span>
              <span className="text-right text-xs text-muted-foreground">
                {figure ? `${name} · ${use}` : use}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Rundungen">
        <div className="grid grid-cols-3 gap-2 px-4 pb-4 text-center text-micro text-muted-foreground">
          {RADII.map(([cls, use]) => (
            <div key={cls}>
              <div className={`mb-1 h-14 border bg-muted ${cls}`} />
              {cls.replace('rounded-', '')}
              <br />
              {use}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Teufel-Zeichnungen">
        {DRAWING_GROUPS.map(([title, names]) => (
          <div key={title} className="px-4 pb-4">
            <ListHeading>{`${title} (${names.length})`}</ListHeading>
            <ul className="grid grid-cols-4 gap-x-2 gap-y-3">
              {names.map((n) => (
                <li key={n} className="grid min-w-0 justify-items-center gap-1">
                  <TeufelIcon name={n} className="size-12 text-foreground" />
                  <span className="max-w-full truncate text-micro text-muted-foreground">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <Section title="Flächen und Text">
        <Swatches tokens={SURFACES} />
      </Section>
      <Section title="Bedeutung">
        <Swatches tokens={MEANINGS} />
      </Section>
      <Section title="Auf einem Foto">
        <Swatches tokens={PHOTO} />
      </Section>

      <Section title="Icons">
        <Piece
          name="Icon-Stufen"
          use="size-3 im Badge · size-4 in Text und Knöpfen · size-5 in Zeilen · size-6 Kopfzeile und Leisten · size-8 Kachel und Zustandsgrafik"
        >
          <div className="flex items-end gap-4 text-muted-foreground">
            <Badge variant="muted">
              <IconTraining aria-hidden />3
            </Badge>
            <IconTraining className="size-4" aria-hidden />
            <IconTraining className="size-5" aria-hidden />
            <IconTraining className="size-6" aria-hidden />
            <IconTraining className="size-8" aria-hidden />
          </div>
        </Piece>
        <div className="grid grid-cols-3 gap-x-2 gap-y-3 px-4 pb-4">
          {Object.entries(icons).map(([name, Icon]) => (
            <div key={name} className="flex min-w-0 items-center gap-2">
              <Icon className="size-5 shrink-0" aria-hidden />
              <span className="truncate text-micro text-muted-foreground">{name.replace(/^Icon/, '')}</span>
            </div>
          ))}
        </div>
      </Section>

      <Dialog open={dialog === 'form'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Uhrzeit</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <TimeField label="Uhrzeit" value={time} onChange={(v) => v && setTime(v)} />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Abbrechen
            </Button>
            <Button onClick={() => setDialog(null)}>Änderungen übernehmen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === 'record'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader
            action={
              <Button
                variant="ghost-destructive"
                size="icon"
                aria-label="Gewicht löschen"
                onClick={() => {
                  setDialog(null);
                  notify.undo('Gewicht gelöscht', () => {});
                }}
              >
                <IconDelete className="size-5" aria-hidden />
              </Button>
            }
          >
            <DialogTitle>Gewicht bearbeiten</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <StatGrid columns={1}>
              <Stat label="Gewicht" value="80,40" unit="kg" size="xl" />
            </StatGrid>
            <KeyValueList dense>
              <KeyValueRow label="Datum" value={fmtDayLong(date)} />
            </KeyValueList>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Abbrechen
            </Button>
            <Button onClick={() => setDialog(null)}>Änderungen übernehmen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NameDialog
        open={dialog === 'nameRefused'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Neue Pose"
        confirmLabel="Speichern"
        defaultName="Von oben"
        refusal={() => 'Höchstens 30 Posen'}
        onConfirm={() => setDialog(null)}
      />
      <NameDialog
        open={dialog === 'name'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Eigener Name"
        confirmLabel="Speichern"
        defaultName="Spätstück"
        onConfirm={(name) => void notify.success(`„${name}“ gespeichert`)}
      />
      <ReanalyzeDialog
        open={dialog === 'reanalyze'}
        onOpenChange={(o) => !o && setDialog(null)}
        hint={{ value: redoHint, onChange: setRedoHint }}
        onConfirm={() => setDialog(null)}
      />
      <DiscardDialog
        open={dialog === 'discard'}
        name="Bowl"
        onKeepEditing={() => setDialog(null)}
        onDiscard={() => setDialog(null)}
        onSave={() => setDialog(null)}
      />
      <DiscardDialog
        open={dialog === 'discardInvalid'}
        name="Bowl"
        canSave={false}
        onKeepEditing={() => setDialog(null)}
        onDiscard={() => setDialog(null)}
        onSave={() => setDialog(null)}
      />
      <DiscardDialog
        open={dialog === 'discardLog'}
        name="Bowl"
        logging
        onKeepEditing={() => setDialog(null)}
        onDiscard={() => setDialog(null)}
        onSave={() => setDialog(null)}
      />
      {fullscreen && (
        <FullscreenOverlay
          title="Vollbild-Layer"
          onClose={() => setFullscreen(false)}
          footer={
            <Button size="lg" onClick={() => setFullscreen(false)}>
              Übernehmen
            </Button>
          }
        >
          <Section title="Inhalt">
            <SectionBody>
              <TextField label="Name" value={text} onChange={setText} />
            </SectionBody>
          </Section>
        </FullscreenOverlay>
      )}
      <ConfirmDialog
        open={dialog === 'confirm'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Endgültig löschen?"
        description="Das lässt sich nicht rückgängig machen."
        confirmLabel="Endgültig löschen"
        destructive
        onConfirm={() => setDialog(null)}
      />
    </Page>
  );
}
