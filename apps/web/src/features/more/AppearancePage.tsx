import { parseISODate, WEEKDAYS_SHORT_DE, weekdayIndex, type ISODate } from '@ft/shared';
import { isIos } from '@/app/pwa';
import { useSessionContext } from '@/app/session';
import { Page, Section, SectionBody } from '@/components/Page';
import { AssistantAppearanceSection } from '@/features/assistant/skins/UploadedSkins';
import { Callout } from '@/components/Callout';
import { StepList } from '@/components/StepList';
import { ChoiceList } from '@/components/ChoiceList';
import { ChoiceTiles } from '@/components/ChoiceTiles';
import { RowTitle } from '@/components/RowTitle';
import { MacroSummary } from '@/features/diary/MacroSummary';
import { StripDay, stripDayClass } from '@/components/StripDay';
import { stripDays } from '@/features/diary/stripDays';
import { useToday } from '@/hooks/data';
import {
  ICON_FILES,
  setDiaryMacrosPref,
  setIconPref,
  setWeekMarksPref,
  setWeekStripPref,
  useAppearance,
  WEEK_MARKS,
  type DiaryMacrosPref,
  type IconPref,
  type WeekStripPref,
} from '@/lib/appearance';
import { ExampleWeek } from './ExampleWeek';
import { ThemeSection } from './ThemeSection';

const DIARY_MACROS: { value: DiaryMacrosPref; label: string }[] = [
  { value: 'numbers', label: 'Zahlen' },
  { value: 'bar', label: 'Mit Balken' },
];
const WEEK_STRIP: { value: WeekStripPref; label: string }[] = [
  { value: 'week', label: 'Kalenderwoche' },
  { value: 'recent', label: 'Letzte Tage' },
];
/** Fixed row of the preview (a portion of chicken fricassee). */
const PREVIEW = { ENERCC: 695, PROT625: 52, CHO: 38, FAT: 36 };

/** A diary row in one look of the macros (not operable). */
function ExampleRow({ variant }: { variant: DiaryMacrosPref }) {
  return (
    <span aria-hidden className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <RowTitle text="Hühner Frikassee" still className="font-medium" />
        <span className="block truncate text-xs text-muted-foreground">500 g</span>
      </span>
      <MacroSummary nutrients={PREVIEW} variant={variant} />
    </span>
  );
}

/** The seven days the week strip shows in one mode, today selected, drawn like the strip (not operable). */
function ExampleDays({ mode, today }: { mode: WeekStripPref; today: ISODate }) {
  return (
    <span aria-hidden className="grid grid-cols-7 gap-1">
      {stripDays(today, today, mode).map((d) => (
        <span
          key={d}
          className={stripDayClass({
            mark: undefined,
            selected: d === today,
            today: d === today,
            variant: 'dots',
          })}
        >
          <StripDay
            weekday={WEEKDAYS_SHORT_DE[weekdayIndex(d)]!}
            day={parseISODate(d).getDate()}
            mark={undefined}
            selected={d === today}
            variant="dots"
          />
        </span>
      ))}
    </span>
  );
}

/** Mehr → Aussehen: app theme, diary macros and logo variant, the same on every device of the account. */
export function AppearancePage() {
  const a = useAppearance();
  const today = useToday();
  const { serverInfo } = useSessionContext();
  const icons: { value: IconPref; label: string; files: string[] }[] = [
    { value: 'auto', label: 'Wie die App', files: [ICON_FILES.light.logo, ICON_FILES.dark.logo] },
    { value: 'light', label: 'Hell', files: [ICON_FILES.light.logo] },
    { value: 'dark', label: 'Dunkel', files: [ICON_FILES.dark.logo] },
  ];
  return (
    <Page title="Aussehen" back="/more" withTabBar={false}>
      <ThemeSection />

      {/* Three separate choices, each a ChoiceList in its own card (design system: ChoiceList). */}
      <Section title="Makros in den Tagebuchzeilen">
        <ChoiceList
          label="Makros in den Tagebuchzeilen"
          value={a.diaryMacros}
          onChange={(v) => setDiaryMacrosPref(v)}
          options={DIARY_MACROS.map((m) => ({
            value: m.value,
            title: m.label,
            preview: <ExampleRow variant={m.value} />,
          }))}
        />
      </Section>

      <Section title="Tage in der Wochenleiste">
        <ChoiceList
          label="Tage in der Wochenleiste"
          value={a.weekStrip}
          onChange={(v) => setWeekStripPref(v)}
          options={WEEK_STRIP.map((m) => ({
            value: m.value,
            title: m.label,
            preview: <ExampleDays mode={m.value} today={today} />,
          }))}
        />
      </Section>

      <Section title="Zeichen in der Wochenleiste">
        <ChoiceList
          label="Zeichen in der Wochenleiste"
          value={a.weekMarks}
          onChange={(v) => setWeekMarksPref(v)}
          options={WEEK_MARKS.map((m) => ({
            value: m.value,
            title: m.label,
            preview: <ExampleWeek variant={m.value} />,
          }))}
        />
      </Section>

      {serverInfo?.assistantEnabled && <AssistantAppearanceSection />}

      <Section title="App-Icon">
        <SectionBody>
          <ChoiceTiles
            label="App-Icon"
            columns={3}
            value={a.icon}
            onChange={(v) => setIconPref(v)}
            options={icons.map((i) => ({
              value: i.value,
              label: i.label,
              picture: (
                <span className="flex items-center">
                  {i.files.map((f, n) => (
                    <img
                      key={f}
                      src={f}
                      width={44}
                      height={44}
                      alt=""
                      className={n > 0 ? '-ml-4' : undefined}
                    />
                  ))}
                </span>
              ),
            }))}
          />
          {isIos() && (
            <Callout title="Icon auf dem Home-Bildschirm">
              <p>
                iOS übernimmt das Icon einmal beim Hinzufügen zum Home-Bildschirm und tauscht es danach nicht
                mehr.
              </p>
              <StepList
                className="mt-2 pr-0 pb-0 pl-5"
                steps={[
                  { title: 'Diese Einstellung wählen' },
                  { title: 'Die App vom Home-Bildschirm entfernen' },
                  { title: 'In Safari über Teilen → „Zum Home-Bildschirm“ neu hinzufügen' },
                ]}
              />
              {/* The consequence of removing the app (allowed); in the callout's 14 px, not as a 12 px step detail. */}
              <p className="mt-2">
                Beim Entfernen löscht iOS die Daten auf dem Gerät; nach dem Anmelden kommen sie vom Server
                zurück.
              </p>
            </Callout>
          )}
        </SectionBody>
      </Section>
    </Page>
  );
}
