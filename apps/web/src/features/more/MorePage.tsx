import type { LinkProps } from '@tanstack/react-router';
import {
  IconAccount,
  IconAppearance,
  IconBody,
  IconCreatine,
  IconData,
  IconDayStart,
  IconDelete,
  IconGlucose,
  IconGoal,
  IconInfo,
  IconMealNames,
  IconMeals,
  IconMic,
  IconOwnFood,
  IconOwnSport,
  IconProfile,
  IconReminder,
  IconShopping,
  IconSteps,
  IconTraining,
  type IconType,
} from '@/components/icons';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import {
  DEFAULT_DAY_START_HOUR,
  dayStartOf,
  MEAL_COUNT,
  posesHint,
  type ISODate,
  type Settings,
  type StepsStatus,
} from '@ft/shared';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { RowArrow, SwitchRow } from '@/components/tappable';
import { useDb, useFeatures, useSession, useSessionContext } from '@/app/session';
import { Page, Section } from '@/components/Page';
import { syncLabel, useSyncState } from '@/components/SyncIndicator';
import { TeufelIcon } from '@/components/TeufelIcon';
import { ownMealNames } from '@/db/diaryMeals';
import { trashCount } from '@/db/trash';
import { useSettings, useToday, useWeights } from '@/hooks/data';
import { useSaveSetting } from '@/hooks/useSaveSetting';
import { creatineMoreHint } from '@/features/more/creatine';
import { dayStartLabel } from '@/features/more/DayStartPage';
import { DEFAULT_WEEK_MARKS, useAppearance, WEEK_MARKS } from '@/lib/appearance';
import { refreshGlucoseStatus, useGlucoseStatus } from '@/lib/glucose';
import { fmtReceived, useStepsStatus } from '@/lib/steps';
import type { TeufelIconName } from '@/lib/teufelIcons';

const THEME_LABEL = { system: 'Wie das System', light: 'Hell', dark: 'Dunkel' } as const;
const ICON_LABEL = { auto: 'wie die App', light: 'hell', dark: 'dunkel' } as const;

function mealNamesHint(settings: Settings): string {
  const own = ownMealNames(settings).length;
  return own > 0 ? `${MEAL_COUNT} Standard · ${own} eigene` : `${MEAL_COUNT} Standard`;
}

/** One 28 px place for a drawing or an icon, so the label stays put when the switch changes. */
function MoreIcon({ icon: Icon, teufel }: { icon: IconType; teufel?: TeufelIconName }) {
  const { teufelIcons } = useAppearance();
  return (
    <span className="grid size-7 place-items-center">
      {teufelIcons && teufel ? (
        <TeufelIcon name={teufel} className="size-7 text-primary" />
      ) : (
        <Icon className="size-5 text-muted-foreground" aria-hidden />
      )}
    </span>
  );
}

function Row({
  to,
  icon,
  teufel,
  label,
  hint,
}: {
  to: LinkProps['to'];
  icon: IconType;
  /** The devil drawing; without one the lucide icon shows in both modes. */
  teufel?: TeufelIconName;
  label: string;
  hint?: string;
}) {
  return (
    <ItemRow
      to={{ to }}
      leading={<MoreIcon icon={icon} teufel={teufel} />}
      title={label}
      subtitle={hint}
      openIcon={<RowArrow />}
    />
  );
}

/** Named only when it is not the default. */
function dayStartHint(settings: Settings): string | undefined {
  const hour = dayStartOf(settings.dayStartHour);
  return hour === DEFAULT_DAY_START_HOUR ? undefined : dayStartLabel(hour);
}

/** The access of a program that sends data; unknown (never asked the server on this device) says nothing. */
function accessHint(
  status: Pick<StepsStatus, 'configured' | 'lastUsedAt'> | null | undefined,
  today: ISODate,
): string | undefined {
  if (!status) return undefined;
  if (!status.configured) return 'Nicht eingerichtet';
  return status.lastUsedAt ? `Zuletzt empfangen ${fmtReceived(status.lastUsedAt, today)}` : 'Eingerichtet';
}

/** Only with the bolus feature. Readings come every few minutes, so what this device remembers is asked anew. */
function GlucoseRow({ today }: { today: ISODate }) {
  const db = useDb();
  const status = useGlucoseStatus();
  useEffect(() => void refreshGlucoseStatus(db), [db]);
  return (
    <Row to="/settings/glucose" icon={IconGlucose} label="Blutzucker" hint={accessHint(status, today)} />
  );
}

export function MorePage() {
  const { db, user } = useSession();
  const { serverInfo } = useSessionContext();
  const settings = useSettings();
  const saveSetting = useSaveSetting();
  const sync = useSyncState();
  const trashed = useLiveQuery(() => trashCount(db), [db]);
  const look = useAppearance();
  const steps = useStepsStatus();
  const { bolus } = useFeatures();
  const today = useToday();
  const weights = useWeights();
  return (
    <Page title="Mehr">
      <Section>
        <ItemList>
          <Row
            to="/goals"
            icon={IconGoal}
            teufel="pyramide-1"
            label="Ziele"
            hint="Ziel, Aktivität, Kalorien, Makros, Nährstoffe"
          />
          <Row
            to="/settings/profile"
            icon={IconProfile}
            teufel="hoerner-1"
            label="Profil"
            hint="Körperdaten, Gewichtseingabe"
          />
          <Row
            to="/settings/meals"
            icon={IconMealNames}
            teufel="dreizack-1"
            label="Mahlzeiten-Namen"
            hint={settings && mealNamesHint(settings)}
          />
          <Row
            to="/settings/poses"
            icon={IconBody}
            teufel="fluegel-1"
            label="Posen"
            hint={settings ? posesHint(settings.poses) : undefined}
          />
          <Row
            to="/settings/day-start"
            icon={IconDayStart}
            teufel="sanduhr-1"
            label="Tagesbeginn"
            hint={settings && dayStartHint(settings)}
          />
          <Row
            to="/settings/creatine"
            icon={IconCreatine}
            teufel="blitz-1"
            label="Kreatin"
            hint={
              settings?.waterPhases && weights
                ? creatineMoreHint(settings.waterPhases, today, weights)
                : undefined
            }
          />
        </ItemList>
      </Section>
      <Section>
        <ItemList>
          <Row to="/custom-foods" icon={IconOwnFood} teufel="kohle-1" label="Eigene Lebensmittel" />
          <Row to="/meals" icon={IconMeals} teufel="flamme-1" label="Meals" />
          <Row to="/custom-sports" icon={IconOwnSport} teufel="hoellenhund-1" label="Eigene Sportarten" />
          <Row to="/trainings" icon={IconTraining} teufel="schwert-2" label="Trainings" />
          <Row to="/shopping" icon={IconShopping} teufel="kette-1" label="Einkaufslisten" />
        </ItemList>
      </Section>
      <Section>
        <ItemList>
          <li>
            <SwitchRow
              icon={<MoreIcon icon={IconTraining} teufel="schwert-2" />}
              label="Training aufs Ziel anrechnen"
              checked={settings?.addExerciseCalories ?? true}
              onCheckedChange={async (v) => {
                if (!settings) return;
                await saveSetting('Anrechnung', { addExerciseCalories: v });
              }}
            />
          </li>
          <li>
            <SwitchRow
              icon={<MoreIcon icon={IconSteps} teufel="fluegel-5" />}
              label="Schritte aufs Ziel anrechnen"
              checked={settings?.addStepsCalories !== false}
              onCheckedChange={async (v) => {
                if (!settings) return;
                await saveSetting('Anrechnung', { addStepsCalories: v });
              }}
            />
          </li>
        </ItemList>
      </Section>
      <Section>
        <ItemList>
          {serverInfo?.assistantEnabled && (
            <Row to="/settings/assistant" icon={IconMic} teufel="daemonenschaedel-1" label="Assistent" />
          )}
          <Row to="/settings/reminder" icon={IconReminder} teufel="ouroboros-1" label="Erinnerung" />
          <Row
            to="/settings/steps"
            icon={IconSteps}
            teufel="fluegel-5"
            label="Schritte"
            hint={accessHint(steps, today)}
          />
          {bolus && <GlucoseRow today={today} />}
          <Row
            to="/settings/appearance"
            icon={IconAppearance}
            teufel="auge-1"
            label="Aussehen"
            hint={`${THEME_LABEL[look.theme]} · Icon ${ICON_LABEL[look.icon]}${look.diaryMacros === 'bar' ? ' · Tagebuch mit Balken' : ''}${look.weekStrip === 'recent' ? ' · Letzte Tage' : ''}${look.weekMarks === DEFAULT_WEEK_MARKS ? '' : ` · ${WEEK_MARKS.find((m) => m.value === look.weekMarks)!.label}`}${look.teufelIcons ? '' : ' · Standard-Icons'}`}
          />
          <Row
            to="/settings/data"
            icon={IconData}
            teufel="wolke-1"
            label="Daten & Sync"
            hint={syncLabel(sync)}
          />
          <Row
            to="/settings/trash"
            icon={IconDelete}
            teufel="asche-1"
            label="Papierkorb"
            hint={
              trashed === undefined
                ? undefined
                : trashed === 0
                  ? 'Leer'
                  : `${trashed} ${trashed === 1 ? 'Eintrag' : 'Einträge'}`
            }
          />
          <Row
            to="/settings/account"
            icon={IconAccount}
            teufel="schluessel-1"
            label="Konto"
            hint={user.email}
          />
          <Row
            to="/about"
            icon={IconInfo}
            teufel="auge-pyramide-1"
            label="Über Fleisch-Teufel"
            hint="Quellen, Lizenzen, Version"
          />
        </ItemList>
      </Section>
    </Page>
  );
}
