import { Link } from '@tanstack/react-router';
import {
  BellRing,
  Dumbbell,
  ChevronRight,
  Database,
  Droplet,
  Footprints,
  Info,
  Palette,
  ListOrdered,
  PersonStanding,
  Mic,
  Salad,
  Sunrise,
  Target,
  Trash2,
  User,
  UserCog,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_DAY_START_HOUR, DEFAULT_POSES, dayStartOf, MEAL_COUNT, type Settings } from '@ft/shared';
import { rowClass } from '@/components/tappable';
import { useSession, useSessionContext } from '@/app/session';
import { Page, Section } from '@/components/Page';
import { syncLabel, useSyncState } from '@/components/SyncIndicator';
import { Switch } from '@/components/ui/switch';
import { TeufelIcon } from '@/components/TeufelIcon';
import { ownMealNames } from '@/db/diaryMeals';
import { trashCount } from '@/db/trash';
import { saveSettings } from '@/db/settings';
import { useSettings, useToday } from '@/hooks/data';
import { creatineMoreHint } from '@/features/more/creatine';
import { dayStartLabel } from '@/features/more/DayStartPage';
import { DEFAULT_WEEK_MARKS, useAppearance, WEEK_MARKS } from '@/lib/appearance';
import { fmtReceived, useStepsStatus } from '@/lib/steps';
import type { TeufelIconName } from '@/lib/teufelIcons';

const THEME_LABEL = { system: 'Wie das System', light: 'Hell', dark: 'Dunkel' } as const;
const ICON_LABEL = { auto: 'wie die App', light: 'hell', dark: 'dunkel' } as const;

function mealNamesHint(settings: Settings): string {
  const own = ownMealNames(settings).length;
  return own > 0 ? `${MEAL_COUNT} Standard · ${own} eigene` : `${MEAL_COUNT} Standard`;
}

function Row({
  to,
  icon: Icon,
  teufel,
  label,
  hint,
}: {
  to: string;
  icon: LucideIcon;
  /** The devil drawing; without one the lucide icon shows in both modes. */
  teufel?: TeufelIconName;
  label: string;
  hint?: string;
}) {
  const { teufelIcons } = useAppearance();
  return (
    <li>
      <Link to={to} className={rowClass}>
        {/* One 28 px place for both, so the label stays put when the switch changes. */}
        <span className="grid size-7 shrink-0 place-items-center">
          {teufelIcons && teufel ? (
            <TeufelIcon name={teufel} className="size-7 text-primary" />
          ) : (
            <Icon className="size-5 text-muted-foreground" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{label}</div>
          {hint && <div className="truncate text-xs text-muted-foreground">{hint}</div>}
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

/** The number of poses, only when the list differs from the defaults. */
function posesHint(settings: Settings): string | undefined {
  const poses = settings.poses;
  if (poses === null || JSON.stringify(poses) === JSON.stringify(DEFAULT_POSES)) return undefined;
  return poses.length === 1 ? '1 Pose' : `${poses.length} Posen`;
}

/** Named only when it is not the default. */
function dayStartHint(settings: Settings): string | undefined {
  const hour = dayStartOf(settings.dayStartHour);
  return hour === DEFAULT_DAY_START_HOUR ? undefined : dayStartLabel(hour);
}

export function MorePage() {
  const { db, user } = useSession();
  const { serverInfo } = useSessionContext();
  const settings = useSettings();
  const sync = useSyncState();
  const trashed = useLiveQuery(() => trashCount(db), [db]);
  const look = useAppearance();
  const steps = useStepsStatus();
  const today = useToday();
  return (
    <Page title="Mehr">
      <Section>
        <ul className="divide-y divide-border/70">
          <Row
            to="/goals"
            icon={Target}
            teufel="pyramide-1"
            label="Ziele"
            hint="Kalorien, Makros je Wochentag, Nährstoffe"
          />
          <Row
            to="/settings/profile"
            icon={User}
            teufel="hoerner-1"
            label="Profil"
            hint="Körperdaten, Aktivität, Zielgewicht"
          />
          <Row
            to="/settings/meals"
            icon={ListOrdered}
            teufel="dreizack-1"
            label="Mahlzeiten-Namen"
            hint={settings && mealNamesHint(settings)}
          />
          <Row
            to="/settings/poses"
            icon={PersonStanding}
            label="Posen"
            hint={settings && posesHint(settings)}
          />
          <Row
            to="/settings/day-start"
            icon={Sunrise}
            teufel="sanduhr-1"
            label="Tagesbeginn"
            hint={settings && dayStartHint(settings)}
          />
          <Row
            to="/settings/creatine"
            icon={Droplet}
            teufel="blitz-1"
            label="Kreatin"
            hint={settings?.waterPhases ? creatineMoreHint(settings.waterPhases, today) : undefined}
          />
        </ul>
      </Section>
      <Section>
        <ul className="divide-y divide-border/70">
          <Row to="/custom-foods" icon={Salad} teufel="kohle-1" label="Eigene Lebensmittel" />
          <Row to="/meals" icon={UtensilsCrossed} teufel="flamme-1" label="Meals" />
          <Row to="/trainings" icon={Dumbbell} teufel="schwert-2" label="Trainings" />
        </ul>
      </Section>
      <Section>
        <div className="flex min-h-14 items-center gap-3 px-4 py-2">
          <label htmlFor="exercise-credit" className="min-w-0 flex-1">
            <div className="font-medium">Training aufs Ziel anrechnen</div>
          </label>
          <Switch
            id="exercise-credit"
            checked={settings?.addExerciseCalories ?? true}
            onCheckedChange={async (v) => {
              if (!settings) return;
              await saveSettings(db, { addExerciseCalories: v });
            }}
          />
        </div>
        <div className="flex min-h-14 items-center gap-3 border-t border-border/70 px-4 py-2">
          <label htmlFor="steps-credit" className="min-w-0 flex-1">
            <div className="font-medium">Schritte aufs Ziel anrechnen</div>
          </label>
          <Switch
            id="steps-credit"
            checked={settings?.addStepsCalories !== false}
            onCheckedChange={async (v) => {
              if (!settings) return;
              await saveSettings(db, { addStepsCalories: v });
            }}
          />
        </div>
      </Section>
      <Section>
        <ul className="divide-y divide-border/70">
          {serverInfo?.assistantEnabled && (
            <Row to="/settings/assistant" icon={Mic} teufel="daemonenschaedel-1" label="Assistent" />
          )}
          <Row to="/settings/reminder" icon={BellRing} teufel="ouroboros-1" label="Erinnerung" />
          <Row
            to="/settings/steps"
            icon={Footprints}
            teufel="fluegel-5"
            label="Schritte"
            hint={
              steps === undefined
                ? undefined
                : steps?.configured
                  ? steps.lastUsedAt
                    ? `Zuletzt empfangen ${fmtReceived(steps.lastUsedAt, today)}`
                    : 'Eingerichtet'
                  : 'Nicht eingerichtet'
            }
          />
          <Row
            to="/settings/appearance"
            icon={Palette}
            teufel="auge-1"
            label="Aussehen"
            hint={`${THEME_LABEL[look.theme]} · Icon ${ICON_LABEL[look.icon]}${look.diaryMacros === 'bar' ? ' · Tagebuch mit Balken' : ''}${look.weekStrip === 'recent' ? ' · Letzte Tage' : ''}${look.weekMarks === DEFAULT_WEEK_MARKS ? '' : ` · ${WEEK_MARKS.find((m) => m.value === look.weekMarks)!.label}`}${look.teufelIcons ? '' : ' · Standard-Icons'}`}
          />
          <Row
            to="/settings/data"
            icon={Database}
            teufel="wolke-1"
            label="Daten & Synchronisation"
            hint={syncLabel(sync)}
          />
          <Row
            to="/settings/trash"
            icon={Trash2}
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
          <Row to="/settings/account" icon={UserCog} teufel="schluessel-1" label="Konto" hint={user.email} />
          <Row
            to="/about"
            icon={Info}
            teufel="auge-pyramide-1"
            label="Über Fleisch-Teufel"
            hint="Quellen, Lizenzen, Version"
          />
        </ul>
      </Section>
    </Page>
  );
}
