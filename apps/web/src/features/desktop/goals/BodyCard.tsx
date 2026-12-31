import {
  ACTIVITY_LABELS_DE,
  GOAL_KINDS,
  GOAL_LABELS_DE,
  goalKindOf,
  weeklyRateForGoal,
  type ActivityLevel,
  type GoalKind,
  type Settings,
} from '@ft/shared';
import { useDb } from '@/app/session';
import { ChoiceList } from '@/components/ChoiceList';
import { PartsCard } from '@/components/desktop/PartsCard';
import { Section, SectionBody } from '@/components/Page';
import { changing } from '@/db/change';
import { saveSettings } from '@/db/settings';
import { useInTurn } from '@/hooks/useInTurn';
import { fmt0, fmt2 } from '@/lib/format';
import { LIMITS } from '@/lib/limits';
import { notifyChanged } from '@/lib/notifyChanged';
import { useDesk } from '../data/deskData';
import { chooseGoal } from './chooseGoal';
import { ProfileNumber } from './ProfileNumber';
import { useSent } from './useSent';

const ACTIVITIES = (Object.keys(ACTIVITY_LABELS_DE) as ActivityLevel[]).map((a) => ({
  value: a,
  ...ACTIVITY_LABELS_DE[a],
}));

/**
 * What the body brings and where it goes; each of it is on this page only and applies at once, with "Rückgängig". Another
 * goal sets the calories, too (`chooseGoal`): `settle` asks about unsaved goals first.
 */
export function BodyCard({ kg, settle }: { kg: number | null; settle: () => Promise<boolean> }) {
  const db = useDb();
  const desk = useDesk();
  const { settings: s, today, goals } = desk;
  const run = useInTurn();
  /** `what` names it in the toast: "Größe geändert". */
  const save = async (what: string, patch: Partial<Settings>) => {
    const change = await run(() => changing(db, [db.settings], () => saveSettings(db, patch)));
    if (change) notifyChanged(db, what, change);
    return change !== undefined;
  };
  const choose = async (goalKind: GoalKind) => {
    const done = await run(async () => {
      if (!(await settle())) return false;
      const { change, kcal } = await chooseGoal(db, {
        goalKind,
        today,
        expenditureKcal: desk.expenditureNow?.kcal ?? null,
      });
      notifyChanged(
        db,
        'Ziel',
        change,
        kcal === null ? {} : { message: `Ziel geändert, ab heute ${fmt0(kcal)}\u00a0kcal am Tag` },
      );
      return true;
    });
    return done === true;
  };
  // Before anything was chosen nothing is marked: the default is nobody's choice.
  const [goalKind, sendGoal] = useSent(s.goalKind ?? (goals.length > 0 ? goalKindOf(s) : null));
  const [activity, sendActivity] = useSent(s.activityLevel);
  return (
    <PartsCard title="Körper und Ziel" span={5}>
      <Section>
        <SectionBody>
          <div className="grid grid-cols-2 items-start gap-3">
            <ProfileNumber
              label="Größe"
              unit="cm"
              integer
              stored={s.heightCm}
              limits={LIMITS.heightCm}
              onSave={(heightCm) => save('Größe', { heightCm })}
            />
            <ProfileNumber
              label="Zielgewicht"
              unit="kg"
              stored={s.targetWeightKg}
              limits={LIMITS.targetWeightKg}
              onSave={(targetWeightKg) => save('Zielgewicht', { targetWeightKg })}
            />
          </div>
        </SectionBody>
      </Section>
      <Section title="Aktivität im Alltag">
        <ChoiceList
          label="Aktivität im Alltag"
          value={activity}
          onChange={(v) => sendActivity(v, (activityLevel) => save('Aktivität', { activityLevel }))}
          options={ACTIVITIES}
        />
      </Section>
      <Section title="Ziel">
        <ChoiceList
          label="Ziel"
          value={goalKind}
          onChange={(v) => sendGoal(v, (kind) => (kind ? choose(kind) : Promise.resolve(false)))}
          options={GOAL_KINDS.map((k) => {
            const rate = kg === null ? 0 : weeklyRateForGoal(k, kg);
            return {
              value: k,
              ...GOAL_LABELS_DE[k],
              trailing: rate === 0 ? undefined : `${rate > 0 ? '+' : ''}${fmt2(rate)}\u00a0kg pro Woche`,
            };
          })}
        />
      </Section>
    </PartsCard>
  );
}
