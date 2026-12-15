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
  WEEKDAYS_SHORT_DE,
  type DayTarget,
  type Goal,
  type MacroPlan,
  type MicroKey,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { Calculator, History } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { choiceHoverClass, textLinkClass } from '@/components/tappable';
import { useDb } from '@/app/session';
import { DiscardDialog } from '@/components/DiscardDialog';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { NumberField } from '@/components/NumberField';
import { Page, Section } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { saveSettings } from '@/db/settings';
import { upsertRecord } from '@/db/write';
import { useCurrentWeight, useGoals, useSettings, useToday } from '@/hooks/data';
import { useSettingsForm } from '@/hooks/useSettingsForm';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const MICRO_ROWS: { key: MicroKey; label: string }[] = [
  { key: N.fiber, label: 'Ballaststoffe (mind.)' },
  { key: N.sugar, label: 'Zucker gesamt (Orientierung)' },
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

  /** Fills protein/carbs/fat from the template for the shown day (or all days) at their calories. */
  function applyPlan() {
    if (!weightKg) return;
    setDays((ds) =>
      ds.map((d, i) =>
        perDay && i !== idx ? d : { ...d, ...macrosForPlan(d.kcal, weightKg, plan), kcal: d.kcal },
      ),
    );
    toast.success('Makros nach Vorlage berechnet. Speichern nicht vergessen');
  }

  const { busy: saving, run } = useSubmitting();
  async function save() {
    await saveSettings(db, { macroPlan: plan });
    await upsertRecord(db, 'goals', dayId.goal(today), () => ({
      id: dayId.goal(today),
      validFrom: today,
      days: weekDays,
      micros,
    }));
    toast.success('Ziele gespeichert, gelten ab heute');
  }

  return (
    <Page
      title="Ziele"
      back="/more"
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={!dirty || saving}
          onClick={() =>
            void run(async () => {
              await save();
              close();
            })
          }
        >
          Ziele speichern
        </Button>
      }
      actions={
        <Button variant="ghost" size="icon" asChild>
          <Link to="/onboarding" aria-label="Neu berechnen">
            <Calculator aria-hidden />
          </Link>
        </Button>
      }
    >
      <Section>
        <div className="flex items-center justify-between gap-3 p-4">
          <Label htmlFor="per-day" className="flex-1">
            Unterschiedliche Ziele je Wochentag
          </Label>
          <Switch
            id="per-day"
            checked={perDay}
            onCheckedChange={(v) => {
              // Off: the shown day's values become the week's (said out loud, nothing silently lost).
              if (!v && days.some((d) => JSON.stringify(d) !== JSON.stringify(day))) {
                setDays(uniformWeek(day));
                toast(`Alle Wochentage übernehmen die Werte von ${WEEKDAYS_LONG_DE[idx] ?? 'Montag'}`);
              }
              setPerDay(v);
            }}
          />
        </div>
        {perDay && (
          <div className="grid grid-cols-7 gap-1 px-4 pb-4" role="tablist" aria-label="Wochentag">
            {WEEKDAYS_SHORT_DE.map((w, i) => (
              <button
                key={w}
                type="button"
                role="tab"
                aria-selected={selected === i}
                aria-label={`${WEEKDAYS_LONG_DE[i]}, ${fmt0(days[i]!.kcal)} kcal`}
                onClick={() => setSelected(i)}
                className={cn(
                  'flex h-14 flex-col items-center justify-center rounded-lg border text-xs transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                  selected === i ? 'border-primary bg-primary text-primary-foreground' : choiceHoverClass,
                )}
              >
                <span>{w}</span>
                <span className="tabular font-semibold">{fmt0(days[i]!.kcal)}</span>
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title={perDay ? WEEKDAYS_LONG_DE[idx] : 'Jeden Tag'}>
        <div className="grid gap-3 px-4 pb-4">
          <NumberField
            label="Kalorien"
            unit="kcal"
            value={day.kcal}
            onValueChange={(v) => setDay({ kcal: v ?? 0 })}
            integer
          />
          <div className="grid grid-cols-3 gap-3">
            <NumberField
              label="Protein"
              unit="g"
              unitAfter
              className="min-w-0"
              value={day.proteinG}
              onValueChange={(v) => setDay({ proteinG: v ?? 0 })}
              integer
            />
            <NumberField
              label="Kohlenh."
              unit="g"
              unitAfter
              className="min-w-0"
              value={day.carbsG}
              onValueChange={(v) => setDay({ carbsG: v ?? 0 })}
              integer
            />
            <NumberField
              label="Fett"
              unit="g"
              unitAfter
              className="min-w-0"
              value={day.fatG}
              onValueChange={(v) => setDay({ fatG: v ?? 0 })}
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
              ` · ${fmt0(((day.proteinG * 4) / day.kcal) * 100)} % Protein, ${fmt0(((day.carbsG * 4) / day.kcal) * 100)} % KH, ${fmt0(((day.fatG * 9) / day.kcal) * 100)} % Fett`}
            {Math.abs(macroKcal - day.kcal) > 50 && (
              <>
                {' '}
                <button
                  type="button"
                  className={textLinkClass({ inline: true })}
                  onClick={() => setDay({ kcal: Math.round(macroKcal) })}
                >
                  Kalorien anpassen
                </button>
              </>
            )}
          </p>
          {perDay && (
            <Button variant="outline" size="sm" onClick={() => setDays(days.map(() => ({ ...day })))}>
              Für alle Tage übernehmen
            </Button>
          )}
        </div>
      </Section>

      <Section title="Makro-Verteilung">
        <div className="grid gap-3 px-4 pb-4">
          <MacroPlanPicker plan={plan} onChange={setPlan} kcal={day.kcal} weightKg={weightKg} />
          <Button variant="outline" disabled={!weightKg} onClick={applyPlan}>
            {perDay ? `Auf ${WEEKDAYS_LONG_DE[idx]} anwenden` : 'Makros übernehmen'}
          </Button>
        </div>
      </Section>

      <Section title="Nährstoff-Ziele">
        <div className="grid gap-3 px-4 pb-4">
          <div className="grid grid-cols-2 items-start gap-3">
            {MICRO_ROWS.map((m) => (
              <NumberField
                key={m.key}
                label={m.label}
                unit="g"
                value={micros[m.key] ?? null}
                onValueChange={(v) => setMicros({ ...micros, [m.key]: v })}
                placeholder={String(microTarget(m.key, day.kcal))}
                hint={micros[m.key] == null ? MICRO_DEFAULTS[m.key].source.split(':')[0] : undefined}
              />
            ))}
          </div>
        </div>
      </Section>

      {goals && goals.length > 0 && (
        <Section
          title={
            <span className="flex items-center gap-2">
              <History className="size-4" aria-hidden /> Verlauf
            </span>
          }
        >
          <ul className="divide-y divide-border/70 pb-1">
            {[...goals].reverse().map((g) => (
              <li key={g.id} className="tabular flex justify-between px-4 py-2 text-sm">
                <span>ab {fmtDate(g.validFrom)}</span>
                <span className="text-muted-foreground">
                  {new Set(g.days.map((d) => d.kcal)).size > 1
                    ? `${fmt0(Math.min(...g.days.map((d) => d.kcal)))} bis ${fmt0(Math.max(...g.days.map((d) => d.kcal)))} kcal`
                    : `${fmt0(g.days[0]!.kcal)} kcal`}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name="die Ziele"
        onKeepEditing={() => blocker.reset?.()}
        onDiscard={() => blocker.proceed?.()}
        onSave={async () => {
          await save();
          blocker.proceed?.();
        }}
      />
    </Page>
  );
}
