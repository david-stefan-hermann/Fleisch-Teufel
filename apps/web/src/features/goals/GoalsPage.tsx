import {
  ACTIVITY_LABELS_DE,
  dayId,
  DEFAULT_MACRO_PLAN,
  FALLBACK_TARGET,
  GOAL_KINDS,
  goalForDate,
  goalKindOf,
  goalSinceOf,
  kcalFromMacros,
  macrosForPlan,
  MICRO_DEFAULTS,
  microTarget,
  N,
  uniformWeek,
  WEEKDAYS_LONG_DE,
  weeklyRateForGoal,
  weightForDay,
  type ActivityLevel,
  type Goal,
  type GoalKind,
  type MicroKey,
  type Settings,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { FooterRow, SwitchRow, TextLink } from '@/components/tappable';
import { CardActions } from '@/components/CardActions';
import { ChoiceList } from '@/components/ChoiceList';
import { useDb } from '@/app/session';
import { DiscardDialog } from '@/components/DiscardDialog';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { WeekdayPicker } from '@/components/WeekdayPicker';
import { FieldNote } from '@/components/Field';
import { NumberField } from '@/components/NumberField';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Page, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { changing, replaces } from '@/db/change';
import { saveSettings } from '@/db/settings';
import { upsertRecord } from '@/db/write';
import { useGoals, useSettings, useToday, useWeights } from '@/hooks/data';
import { useFollowStored } from '@/hooks/useFollowStored';
import { useSettingsForm } from '@/hooks/useSettingsForm';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtDate, NO_VALUE } from '@/lib/format';
import { LIMITS, rangeError } from '@/lib/limits';
import { useInPageCard } from '@/lib/pageFrame';
import { dayTargetErrors, firstDayTargetError, isDayTarget, type DayTargetInput } from './dayTargetErrors';
import { cn } from '@/lib/utils';

const MICRO_ROWS: { key: MicroKey; label: string }[] = [
  { key: N.fiber, label: 'Ballaststoffe (mind.)' },
  { key: N.sugar, label: 'Zucker (Orientierung)' },
  { key: N.satFat, label: 'Ges. Fettsäuren (max.)' },
  { key: N.salt, label: 'Salz (max.)' },
];

const GOAL_OPTIONS: Record<GoalKind, string> = {
  lose: 'Abnehmen',
  maintain: 'Gewicht halten',
  gain_beginner: 'Muskeln aufbauen · unter 2 Jahre',
  gain_advanced: 'Muskeln aufbauen · ab 2 Jahren',
};

/** The settings this form owns besides the macro plan. */
const bodyFields = (s: Settings) => ({
  goalKind: s.goalKind,
  weeklyRateKg: s.weeklyRateKg,
  activityLevel: s.activityLevel,
  targetWeightKg: s.targetWeightKg,
});
type BodyFields = ReturnType<typeof bodyFields>;

/** What a goals record holds, for the comparison with the stored one (empty micro fields count as unset). */
function targetsKey(days: DayTargetInput[], micros: Partial<Record<MicroKey, number | null>>) {
  const set = Object.entries(micros)
    .filter(([, v]) => v != null)
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify({ days, micros: set });
}

/** Whether the weekdays have goals of their own. */
const differ = (days: readonly DayTargetInput[]) =>
  days.some((x) => JSON.stringify(x) !== JSON.stringify(days[0]));

const kcalText = (kcal: number | null) => (kcal === null ? NO_VALUE : fmt0(kcal));

/**
 * Goal and activity (kept in the settings) and the macro goals in grams, per weekday (feature #6), with history via
 * `validFrom`. In a card the card beside it has goal and activity (`BodyCard`).
 */
export function GoalsPage() {
  const today = useToday();
  const goals = useGoals();
  const settings = useSettings();
  const weights = useWeights();
  // Also not before the weights are read: a goal chosen without one would keep the old weekly rate.
  if (!goals || !settings || !weights) return null;
  const weightKg = weightForDay(weights, today) ?? null;
  return <GoalsForm goals={goals} today={today} settings={settings} weightKg={weightKg} />;
}

function GoalsForm({
  goals,
  today,
  settings,
  weightKg,
}: {
  goals: Goal[];
  today: string;
  settings: Settings;
  weightKg: number | null;
}) {
  const db = useDb();
  const initialPlan = settings.macroPlan ?? DEFAULT_MACRO_PLAN;
  const [plan, setPlan] = useState(initialPlan);
  // False while a field of the own macro split holds a value it refuses (the plan keeps the last valid one).
  const [planValid, setPlanValid] = useState(true);
  const current = goalForDate(goals, today);
  const [days, setDays] = useState<DayTargetInput[]>(() =>
    (current?.days ?? uniformWeek(FALLBACK_TARGET)).map((x) => ({ ...x })),
  );
  const [perDay, setPerDay] = useState(() => differ(days));
  const [selected, setSelected] = useState(0);
  const [micros, setMicros] = useState<Partial<Record<MicroKey, number | null>>>(current?.micros ?? {});
  const savedDays = (current?.days ?? uniformWeek(FALLBACK_TARGET)).map((x) => ({ ...x }));
  const savedTargets = targetsKey(savedDays, current?.micros ?? {});
  const weekDays = perDay ? days : uniformWeek(days[0]!);
  const formTargets = targetsKey(weekDays, micros);
  const targetsChanged = formTargets !== savedTargets;
  const savedPlan = JSON.stringify(initialPlan);
  const formPlan = JSON.stringify(plan);
  const planChanged = formPlan !== savedPlan;
  const inCard = useInPageCard();
  // Each on its own: a changed macro plan must not hold back (and then overwrite) targets set on another device.
  useFollowStored(savedPlan, formPlan, () => setPlan(initialPlan));
  useFollowStored(savedTargets, formTargets, () => {
    setDays(savedDays);
    setPerDay(differ(savedDays));
    setMicros(current?.micros ?? {});
  });
  // Only what the person chose or typed; every other field follows the stored settings and is never written.
  const [edits, setEdits] = useState<Partial<BodyFields>>({});
  const storedBody = bodyFields(settings);
  const body = { ...storedBody, ...edits };
  const bodyPatch: Partial<BodyFields> = inCard
    ? {}
    : Object.fromEntries(
        Object.entries(edits).filter(([key, value]) => value !== storedBody[key as keyof BodyFields]),
      );
  const setBody = (patch: Partial<BodyFields>) => setEdits((e) => ({ ...e, ...patch }));
  const targetWeightError = inCard ? null : rangeError(body.targetWeightKg, LIMITS.targetWeightKg, 'kg');
  const dirty = planChanged || targetsChanged || Object.keys(bodyPatch).length > 0;
  const { blocker, close } = useSettingsForm(dirty, '/more');

  const idx = perDay ? selected : 0;
  const day = days[idx]!;
  const setDay = (patch: Partial<DayTargetInput>) =>
    setDays((ds) => ds.map((d, i) => (perDay ? (i === idx ? { ...d, ...patch } : d) : { ...d, ...patch })));
  // Empty fields: what needs their value shows none; the template and the nutrient targets keep the stored calories.
  const { kcal, proteinG, carbsG, fatG } = day;
  const basisKcal = kcal ?? savedDays[idx]!.kcal;
  const macroKcal =
    proteinG === null || carbsG === null || fatG === null ? null : kcalFromMacros({ proteinG, carbsG, fatG });
  const off = kcal !== null && macroKcal !== null && Math.abs(macroKcal - kcal) > 50;
  const share = (g: number | null, perG: number) =>
    g === null || !kcal ? NO_VALUE : fmt0(((g * perG) / kcal) * 100);
  const errors = dayTargetErrors(day);
  // A refused value of a weekday that is not shown blocks saving too: it is named under the weekdays.
  const invalidDay = weekDays.findIndex((d) => firstDayTargetError(d) !== null);
  const otherDayError =
    perDay && invalidDay >= 0 && firstDayTargetError(day) === null
      ? `${WEEKDAYS_LONG_DE[invalidDay]}: ${firstDayTargetError(days[invalidDay]!)}`
      : null;
  const microError = (key: MicroKey) => rangeError(micros[key] ?? null, LIMITS.micro, 'g');
  const valid =
    targetWeightError === null &&
    planValid &&
    invalidDay < 0 &&
    MICRO_ROWS.every((m) => microError(m.key) === null);
  const weekdayNoteId = useId();

  /** Fills protein/carbs/fat from the template for the shown day (or all days) at their calories. */
  function applyPlan() {
    if (!weightKg) return;
    setDays((ds) =>
      ds.map((d, i) =>
        (perDay && i !== idx) || d.kcal === null
          ? d
          : { ...d, ...macrosForPlan(d.kcal, weightKg, plan), kcal: d.kcal },
      ),
    );
  }

  const { busy: saving, run } = useSubmitting();
  async function save() {
    // Every way here is blocked while a field is empty; this tells the types.
    if (!weekDays.every(isDayTarget)) return;
    const patch = { ...bodyPatch, ...(planChanged && { macroPlan: plan }) };
    const change = await changing(db, [db.settings, db.goals], async () => {
      if (Object.keys(patch).length > 0) {
        const since = patch.goalKind ? goalSinceOf(settings, patch.goalKind, today) : {};
        await saveSettings(db, { ...patch, ...since });
      }
      if (targetsChanged)
        await upsertRecord(db, 'goals', dayId.goal(today), () => ({
          id: dayId.goal(today),
          validFrom: today,
          days: weekDays,
          micros,
        }));
    });
    if (!targetsChanged) notifyChanged(db, 'Ziele', change);
    // The first goals replace nothing; settings written with them can still be taken back.
    else if (current || replaces(change.filter((c) => c.table === 'settings')))
      notifyChanged(db, 'Ziele', change, { message: 'Ziele geändert, gelten ab heute' });
    else notify.success('Ziele gespeichert, gelten ab heute');
  }

  return (
    <Page
      title="Ziele"
      back="/more"
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={!dirty || !valid}
          busy={saving}
          onClick={() =>
            void run(async () => {
              await save();
              close();
            })
          }
        >
          Speichern
        </Button>
      }
    >
      {/* In a card the card beside it has both ("Körper und Ziel") and applies them at once. */}
      {!inCard && (
        <>
          <Section title="Ziel">
            {/* Set up before the goals: shows the goal the stored rate means, saved only when changed. */}
            <ChoiceList
              label="Ziel"
              value={body.goalKind ?? goalKindOf(body)}
              onChange={(goalKind) =>
                setBody({
                  goalKind,
                  weeklyRateKg: weightKg !== null ? weeklyRateForGoal(goalKind, weightKg) : body.weeklyRateKg,
                })
              }
              options={GOAL_KINDS.map((k) => ({ value: k, title: GOAL_OPTIONS[k] }))}
            />
            <SectionBody divided>
              <div className="grid grid-cols-2 items-start gap-3">
                <NumberField
                  label="Zielgewicht"
                  unit="kg"
                  value={body.targetWeightKg}
                  onValueChange={(v) => setBody({ targetWeightKg: v })}
                  error={targetWeightError}
                  deferError
                />
              </div>
            </SectionBody>
          </Section>
          <Section title="Aktivität im Alltag">
            <ChoiceList
              label="Aktivität im Alltag"
              value={body.activityLevel}
              onChange={(activityLevel) => setBody({ activityLevel })}
              options={(Object.keys(ACTIVITY_LABELS_DE) as ActivityLevel[]).map((a) => ({
                value: a,
                ...ACTIVITY_LABELS_DE[a],
              }))}
            />
          </Section>
        </>
      )}
      <Section>
        <SwitchRow
          label="Unterschiedliche Ziele je Wochentag"
          checked={perDay}
          onCheckedChange={(v) => {
            // Off: the shown day's values become the week's (said out loud, nothing silently lost).
            if (!v && days.some((d) => JSON.stringify(d) !== JSON.stringify(day))) {
              setDays(uniformWeek(day));
              notify(`Werte von ${WEEKDAYS_LONG_DE[idx] ?? 'Montag'} für alle Tage übernommen`);
            }
            setPerDay(v);
          }}
        />
        {perDay && (
          // Right under the switch row: no space of its own above.
          <SectionBody className="gap-1.5 pt-0">
            <WeekdayPicker
              label="Wochentag"
              value={selected}
              onChange={setSelected}
              sub={(i) => kcalText(days[i]!.kcal)}
              subLabel={(i) => `${kcalText(days[i]!.kcal)} kcal`}
            />
            <FieldNote id={weekdayNoteId} error={otherDayError} />
          </SectionBody>
        )}
      </Section>

      <Section title={perDay ? WEEKDAYS_LONG_DE[idx] : 'Jeden Tag'}>
        <SectionBody>
          <NumberField
            label="Kalorien"
            unit="kcal"
            value={day.kcal}
            onValueChange={(v) => setDay({ kcal: v })}
            error={errors.kcal}
            deferError
            integer
          />
          {/* The macro row of every form (quick entry, onboarding): three fields side by side. */}
          <div className="grid grid-cols-3 gap-3">
            <NumberField
              label="Protein"
              unit="g"
              value={day.proteinG}
              onValueChange={(v) => setDay({ proteinG: v })}
              error={errors.proteinG}
              deferError
              integer
            />
            <NumberField
              label="Kohlenh."
              unit="g"
              value={day.carbsG}
              onValueChange={(v) => setDay({ carbsG: v })}
              error={errors.carbsG}
              deferError
              integer
            />
            <NumberField
              label="Fett"
              unit="g"
              value={day.fatG}
              onValueChange={(v) => setDay({ fatG: v })}
              error={errors.fatG}
              deferError
              integer
            />
          </div>
          <p className={cn('text-xs', off ? 'text-warn-text' : 'text-muted-foreground')}>
            Makros ergeben {kcalText(macroKcal)} kcal
            {kcal !== 0 &&
              ` · ${share(proteinG, 4)}\u00a0% Protein, ${share(carbsG, 4)}\u00a0% KH, ${share(fatG, 9)}\u00a0% Fett`}
            {off && (
              <>
                {' '}
                <TextLink inline onClick={() => setDay({ kcal: Math.round(macroKcal!) })}>
                  Kalorien anpassen
                </TextLink>
              </>
            )}
          </p>
        </SectionBody>
        {perDay && (
          <CardActions>
            <Button variant="outline" onClick={() => setDays(days.map(() => ({ ...day })))}>
              Für alle Tage übernehmen
            </Button>
          </CardActions>
        )}
        <FooterRow asChild icon="right">
          <Link to="/onboarding">
            <span>Ziele neu berechnen</span>
          </Link>
        </FooterRow>
      </Section>

      <Section title="Makro-Verteilung">
        <MacroPlanPicker
          plan={plan}
          onChange={setPlan}
          onValidChange={setPlanValid}
          kcal={basisKcal}
          weightKg={weightKg}
        >
          <Button variant="outline" disabled={!weightKg || !planValid || kcal === null} onClick={applyPlan}>
            {perDay ? `Auf ${WEEKDAYS_LONG_DE[idx]} anwenden` : 'Makros übernehmen'}
          </Button>
        </MacroPlanPicker>
      </Section>

      <Section title="Nährstoff-Ziele">
        <SectionBody>
          <div className="grid grid-cols-2 items-start gap-3">
            {MICRO_ROWS.map((m) => (
              <NumberField
                key={m.key}
                label={m.label}
                unit="g"
                value={micros[m.key] ?? null}
                onValueChange={(v) => setMicros({ ...micros, [m.key]: v })}
                error={microError(m.key)}
                deferError
                placeholder={String(microTarget(m.key, basisKcal))}
                hint={micros[m.key] == null ? MICRO_DEFAULTS[m.key].source.split(':')[0] : undefined}
              />
            ))}
          </div>
        </SectionBody>
      </Section>

      {/* In a card the table beside it shows them ("Wirkung der Ziele"). */}
      {!inCard && goals && goals.length > 0 && (
        <Section title="Verlauf">
          <KeyValueList>
            {[...goals].reverse().map((g) => (
              <KeyValueRow
                key={g.id}
                label={`ab ${fmtDate(g.validFrom)}`}
                value={
                  new Set(g.days.map((d) => d.kcal)).size > 1
                    ? `${fmt0(Math.min(...g.days.map((d) => d.kcal)))} bis ${fmt0(Math.max(...g.days.map((d) => d.kcal)))} kcal`
                    : `${fmt0(g.days[0]!.kcal)} kcal`
                }
              />
            ))}
          </KeyValueList>
        </Section>
      )}
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name="die Ziele"
        onKeepEditing={() => blocker.reset?.()}
        onDiscard={() => blocker.proceed?.()}
        canSave={valid}
        onSave={async () => {
          await save();
          blocker.proceed?.();
        }}
      />
    </Page>
  );
}
