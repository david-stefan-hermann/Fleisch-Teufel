import { MAX_WATER_PHASES, type ISODate, type WaterPhase, type WeightPoint } from '@ft/shared';
import { IconAdd, IconCreatine, IconDelete } from '@/components/icons';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { ComputedValueField } from '@/components/ComputedValueField';
import { NumberField } from '@/components/NumberField';
import { EmptyState, Page } from '@/components/Page';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DateField } from '@/components/DateField';
import { RangeSwitch } from '@/components/RangeSwitch';
import { putWaterPhase, removeWaterPhase, restoreWaterPhase, undoWaterPhase } from '@/db/waterPhases';
import { useSettings, useToday, useWeights } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtDate } from '@/lib/format';
import {
  newPhaseForm,
  PHASE_TITLE,
  phaseFormState,
  phaseRowDetail,
  phaseRowValue,
  phaseToForm,
  switchKind,
  type PhaseForm,
  type PhaseKind,
} from './creatine';

/** Mehr → Kreatin: the creatine phases whose days the expenditure, the trends and the forecast leave out. */
const PHASE_OPTIONS = (['creatine_load', 'creatine_stop'] as const satisfies readonly PhaseKind[]).map(
  (k) => ({ value: k, label: PHASE_TITLE[k] }),
);

export function CreatinePage() {
  const db = useDb();
  const today = useToday();
  const settings = useSettings();
  const weights = useWeights();
  const phases = settings?.waterPhases ?? [];
  // `editing`: the phase whose dialog is open; `null` = a new one, `undefined` = closed.
  const [editing, setEditing] = useState<WaterPhase | null | undefined>(undefined);
  const remove = async (p: WaterPhase) => {
    await removeWaterPhase(db, p.start);
    notify.undo(
      `${PHASE_TITLE[p.kind]} gelöscht`,
      () =>
        void restoreWaterPhase(db, p).then(
          (ok) => ok || notify.error('Nicht wiederhergestellt: überschneidet sich mit einer anderen Phase'),
        ),
    );
  };
  const newestFirst = [...phases].sort((a, b) => b.start.localeCompare(a.start));
  return (
    <Page
      title="Kreatin"
      back="/more"
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={!settings || phases.length >= MAX_WATER_PHASES}
          onClick={() => setEditing(null)}
        >
          <IconAdd aria-hidden /> Neue Phase
        </Button>
      }
    >
      {settings && phases.length === 0 && <EmptyState icon={<IconCreatine />} title="Noch keine Phasen" />}
      <ItemList onPage label="Phasen">
        {weights &&
          newestFirst.map((p) => {
            const value = phaseRowValue(p, phases, weights, today);
            return (
              <ItemRow
                key={p.start}
                title={PHASE_TITLE[p.kind]}
                badges={value.edited && <Badge variant="secondary">geändert</Badge>}
                subtitle={phaseRowDetail(p, phases, weights, today)}
                value={value.text ? { value: value.text, unit: 'kg' } : undefined}
                onOpen={() => setEditing(p)}
                onPage
                deleteLabel={`${PHASE_TITLE[p.kind]} vom ${fmtDate(p.start)} löschen`}
                onDelete={() => void remove(p)}
              />
            );
          })}
      </ItemList>
      {weights && (
        <PhaseDialog
          open={editing !== undefined}
          onOpenChange={(o) => !o && setEditing(undefined)}
          phase={editing ?? null}
          phases={phases}
          weights={weights}
          today={today}
          onDelete={editing ? () => void remove(editing) : undefined}
        />
      )}
    </Page>
  );
}

function PhaseDialog({
  open,
  onOpenChange,
  phase,
  phases,
  weights,
  today,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** The phase being edited; null = a new one. */
  phase: WaterPhase | null;
  phases: readonly WaterPhase[];
  weights: readonly WeightPoint[];
  today: ISODate;
  onDelete?: () => void;
}) {
  const db = useDb();
  const [form, setForm] = useState<PhaseForm>(() => (phase ? phaseToForm(phase) : newPhaseForm(today)));
  const [prevKey, setPrevKey] = useState('');
  // Start again whenever the dialog opens or another phase is opened.
  const key = `${open}-${phase?.start ?? ''}`;
  if (key !== prevKey) {
    setPrevKey(key);
    setForm(phase ? phaseToForm(phase) : newPhaseForm(today));
  }
  const state = phaseFormState(form, phases, weights, today, phase?.start ?? null);
  const set = (patch: Partial<PhaseForm>) => setForm((f) => ({ ...f, ...patch }));
  const { run, busy } = useSubmitting();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader
          action={
            phase &&
            onDelete && (
              <Button
                variant="ghost-destructive"
                size="icon"
                aria-label="Phase löschen"
                onClick={() => {
                  onDelete();
                  onOpenChange(false);
                }}
              >
                <IconDelete className="size-5" aria-hidden />
              </Button>
            )
          }
        >
          <DialogTitle>Kreatin-Phase</DialogTitle>
        </DialogHeader>
        <DialogBody className="grid gap-4">
          <RangeSwitch
            label="Art der Phase"
            options={PHASE_OPTIONS}
            value={form.kind}
            onChange={(kind) => setForm((f) => switchKind(f, kind))}
          />
          <DateField
            label={form.kind === 'creatine_load' ? 'Beginn' : 'Abgesetzt am'}
            value={form.start}
            max={null}
            onChange={(v) => v && set({ start: v })}
            error={state.errors.start}
          />
          <div className="grid grid-cols-2 items-start gap-3">
            <NumberField
              label="Dauer"
              unit="Tage"
              integer
              value={form.days}
              onValueChange={(days) => set({ days, daysTouched: true })}
              hint={state.hints.days}
              error={state.errors.days}
            />
            <NumberField
              label="Puffer danach"
              unit="Tage"
              integer
              value={form.bufferDays}
              onValueChange={(bufferDays) => set({ bufferDays, daysTouched: true })}
              hint={state.hints.bufferDays}
              error={state.errors.bufferDays}
            />
          </div>
          <ComputedValueField
            label="Wasser"
            computed={state.computed}
            own={form.own}
            onOwnChange={(own) => set({ own })}
            unit="kg"
            decimals={1}
            tone="neutral"
            note={state.note}
            error={state.errors.own}
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            disabled={!state.valid}
            busy={busy}
            onClick={() =>
              void run(async () => {
                const saved = state.phase!;
                const over = await putWaterPhase(db, saved, phase?.start ?? null);
                onOpenChange(false);
                if (over.length > 0)
                  notifyChanged(db, 'Kreatin-Phase', () => undoWaterPhase(db, saved, over));
              })
            }
          >
            {phase ? 'Änderungen übernehmen' : 'Speichern'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
