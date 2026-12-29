import {
  dayId,
  DEFAULT_MACRO_PLAN,
  FALLBACK_TARGET,
  goalForDate,
  kcalFromMacros,
  macrosForPlan,
  MICRO_DEFAULTS,
  microTarget,
  N,
  uniformWeek,
  WEEKDAYS_LONG_DE,
  type DayTarget,
  type Goal,
  type MacroPlan,
  type MicroKey,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { FooterRow, SwitchRow, TextLink } from '@/components/tappable';
import { CardActions } from '@/components/CardActions';
import { useDb } from '@/app/session';
import { DiscardDialog } from '@/components/DiscardDialog';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { WeekdayPicker } from '@/components/WeekdayPicker';
import { FieldNote } from '@/components/Field';
import { NumberField } from '@/components/NumberField';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Page, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { changing } from '@/db/change';
import { saveSettings } from '@/db/settings';
import { upsertRecord } from '@/db/write';
import { useCurrentWeight, useGoals, useSettings, useToday } from '@/hooks/data';
import { useSettingsForm } from '@/hooks/useSettingsForm';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtDate } from '@/lib/format';
import { LIMITS, rangeError } from '@/lib/limits';
import { dayTargetErrors, firstDayTargetError } from './dayTargetErrors';
import { cn } from '@/lib/utils';

const MICRO_ROWS: { key: MicroKey; label: string }[] = [
  { key: N.fiber, label: 'Ballaststoffe (mind.)' },
  { key: N.sugar, label: 'Zucker (Orientierung)' },
  { key: N.satFat, label: 'Ges. Fettsäuren (max.)' },
  { key: N.salt, label: 'Salz (max.)' },
];

/** What saving writes, for the comparison with the stored state (empty micro fields count as unset). */
function goalsKey(plan: MacroPlan, days: DayTarget[], micros: Partial<Record<MicroKey, number | null>>) {
  const set = Object.entries(micros)
    .filter(([, v]) => v != null)
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify({ plan, days, micros: set });
}

/** Macro goals in grams, per weekday (feature #6), with history via `validFrom`. */
export function GoalsPage() {
  const today = useToday();
  const goals = useGoals();
  const settings = useSettings();
  const weight = useCurrentWeight(today);
  if (!goals || !settings) return null;
  return (
    <GoalsForm
      goals={goals}
      today={today}
      initialPlan={settings.macroPlan ?? DEFAULT_MACRO_PLAN}
      weightKg={weight ?? null}
    />
  );
}

function GoalsForm({
  goals,
  today,
  initialPlan,
  weightKg,
}: {
  goals: Goal[];
  today: string;
  initialPlan: MacroPlan;
  weightKg: number | null;
}) {
  const db = useDb();
  const [plan, setPlan] = useState(initialPlan);
  // False while a field of the own macro split holds a value it refuses (the plan keeps the last valid one).
  const [planValid, setPlanValid] = useState(true);
  const current = goalForDate(goals, today);
  const [days, setDays] = useState<DayTarget[]>(() =>
    (current?.days ?? uniformWeek(FALLBACK_TARGET)).map((x) => ({ ...x })),
  );
  const [perDay, setPerDay] = useState(() => days.some((x) => JSON.stringify(x) !== JSON.stringify(days[0])));
  const [selected, setSelected] = useState(0);
  const [micros, setMicros] = useState<Partial<Record<MicroKey, number | null>>>(current?.micros ?? {});
  const savedDays = (current?.days ?? uniformWeek(FALLBACK_TARGET)).map((x) => ({ ...x }));
  const savedKey = goalsKey(initialPlan, savedDays, current?.micros ?? {});
  const weekDays = perDay ? days : uniformWeek(days[0]!);
  const dirty = goalsKey(plan, weekDays, micros) !== savedKey;
  const { blocker, close } = useSettingsForm(dirty, '/more');

  const idx = perDay ? selected : 0;
  const day = days[idx]!;
  const setDay = (patch: Partial<DayTarget>) =>
    setDays((ds) => ds.map((d, i) => (perDay ? (i === idx ? { ...d, ...patch } : d) : { ...d, ...patch })));
  const macroKcal = kcalFromMacros(day);
  const errors = dayTargetErrors(day);
  // A refused value of a weekday that is not shown blocks saving too: it is named under the weekdays.
  const invalidDay = weekDays.findIndex((d) => firstDayTargetError(d) !== null);
  const otherDayError =
    perDay && invalidDay >= 0 && firstDayTargetError(day) === null
      ? `${WEEKDAYS_LONG_DE[invalidDay]}: ${firstDayTargetError(days[invalidDay]!)}`
      : null;
  const microError = (key: MicroKey) => rangeError(micros[key] ?? null, LIMITS.micro, 'g');
  const valid = planValid && invalidDay < 0 && MICRO_ROWS.every((m) => microError(m.key) === null);
  const weekdayNoteId = useId();

  /** Fills protein/carbs/fat from the template for the shown day (or all days) at their calories. */
  function applyPlan() {
    if (!weightKg) return;
    setDays((ds) =>
      ds.map((d, i) =>
        perDay && i !== idx ? d : { ...d, ...macrosForPlan(d.kcal, weightKg, plan), kcal: d.kcal },
      ),
    );
  }

  const { busy: saving, run } = useSubmitting();
  async function save() {
    const change = await changing(db, [db.settings, db.goals], async () => {
      await saveSettings(db, { macroPlan: plan });
      await upsertRecord(db, 'goals', dayId.goal(today), () => ({
        id: dayId.goal(today),
        validFrom: today,
        days: weekDays,
        micros,
      }));
    });
    if (current) notifyChanged(db, 'Ziele', change, { message: 'Ziele geändert, gelten ab heute' });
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
              sub={(i) => fmt0(days[i]!.kcal)}
              subLabel={(i) => `${fmt0(days[i]!.kcal)} kcal`}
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
            onValueChange={(v) => setDay({ kcal: v ?? 0 })}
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
              onValueChange={(v) => setDay({ proteinG: v ?? 0 })}
              error={errors.proteinG}
              deferError
              integer
            />
            <NumberField
              label="Kohlenh."
              unit="g"
              value={day.carbsG}
              onValueChange={(v) => setDay({ carbsG: v ?? 0 })}
              error={errors.carbsG}
              deferError
              integer
            />
            <NumberField
              label="Fett"
              unit="g"
              value={day.fatG}
              onValueChange={(v) => setDay({ fatG: v ?? 0 })}
              error={errors.fatG}
              deferError
              integer
            />
          </div>
          <p
            className={cn(
              'text-xs',
              Math.abs(macroKcal - day.kcal) > 50 ? 'text-warn-text' : 'text-muted-foreground',
            )}
          >
            Makros ergeben {fmt0(macroKcal)} kcal
            {day.kcal > 0 &&
              ` · ${fmt0(((day.proteinG * 4) / day.kcal) * 100)}\u00a0% Protein, ${fmt0(((day.carbsG * 4) / day.kcal) * 100)}\u00a0% KH, ${fmt0(((day.fatG * 9) / day.kcal) * 100)}\u00a0% Fett`}
            {Math.abs(macroKcal - day.kcal) > 50 && (
              <>
                {' '}
                <TextLink inline onClick={() => setDay({ kcal: Math.round(macroKcal) })}>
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
          kcal={day.kcal}
          weightKg={weightKg}
        >
          <Button variant="outline" disabled={!weightKg || !planValid} onClick={applyPlan}>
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
                placeholder={String(microTarget(m.key, day.kcal))}
                hint={micros[m.key] == null ? MICRO_DEFAULTS[m.key].source.split(':')[0] : undefined}
              />
            ))}
          </div>
        </SectionBody>
      </Section>

      {goals && goals.length > 0 && (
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
