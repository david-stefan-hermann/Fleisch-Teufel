import { MAX_WATER_PHASES, type ISODate, type WaterPhase, type WeightPoint } from '@ft/shared';
import { Droplet, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { ComputedValueField } from '@/components/ComputedValueField';
import { NumberField } from '@/components/NumberField';
import { EmptyState, Page } from '@/components/Page';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { rowClass } from '@/components/tappable';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { putWaterPhase, removeWaterPhase, restoreWaterPhase } from '@/db/waterPhases';
import { useSettings, useToday, useWeights } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtDate } from '@/lib/format';
import { cn } from '@/lib/utils';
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
    toast(`${PHASE_TITLE[p.kind]} gelöscht`, {
      action: {
        label: 'Rückgängig',
        onClick: () =>
          void restoreWaterPhase(db, p).then(
            (ok) => ok || toast.error('Nicht wiederhergestellt: überschneidet sich mit einer anderen Phase.'),
          ),
      },
    });
  };
  const newestFirst = [...phases].sort((a, b) => b.start.localeCompare(a.start));
  return (
    <Page title="Kreatin" back="/more" withTabBar={false}>
      <Button
        variant="outline"
        className="mb-3 w-full"
        disabled={!settings || phases.length >= MAX_WATER_PHASES}
        onClick={() => setEditing(null)}
      >
        <Plus aria-hidden /> Neue Phase
      </Button>
      {settings && phases.length === 0 && <EmptyState icon={<Droplet />} title="Noch keine Phasen" />}
      <ul className="-mx-4 divide-y divide-border/70">
        {weights &&
          newestFirst.map((p) => {
            const value = phaseRowValue(p, phases, weights, today);
            return (
              <li key={p.start}>
                <SwipeToDelete
                  label={`${PHASE_TITLE[p.kind]} vom ${fmtDate(p.start)} löschen`}
                  contentClassName="bg-background"
                  onDelete={() => void remove(p)}
                >
                  <button
                    type="button"
                    onClick={() => setEditing(p)}
                    className={cn(rowClass, 'w-full text-left')}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium">{PHASE_TITLE[p.kind]}</span>
                        {value.edited && (
                          <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[11px] font-normal">
                            geändert
                          </Badge>
                        )}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {phaseRowDetail(p, phases, weights, today)}
                      </div>
                    </div>
                    {value.text && <div className="tabular font-semibold">{value.text}</div>}
                  </button>
                </SwipeToDelete>
              </li>
            );
          })}
      </ul>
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
        <DialogHeader>
          <DialogTitle>Kreatin-Phase</DialogTitle>
        </DialogHeader>
        <DialogBody className="grid gap-4">
          <ToggleGroup
            type="single"
            variant="outline"
            value={form.kind}
            onValueChange={(v) => v && setForm((f) => switchKind(f, v as PhaseKind))}
            className="w-full rounded-lg"
          >
            <ToggleGroupItem value="creatine_load" className="h-10 flex-1">
              {PHASE_TITLE.creatine_load}
            </ToggleGroupItem>
            <ToggleGroupItem value="creatine_stop" className="h-10 flex-1">
              {PHASE_TITLE.creatine_stop}
            </ToggleGroupItem>
          </ToggleGroup>
          <div className="grid gap-1.5">
            <Label htmlFor="phase-start">{form.kind === 'creatine_load' ? 'Beginn' : 'Abgesetzt am'}</Label>
            <Input
              id="phase-start"
              type="date"
              value={form.start}
              onChange={(e) => e.target.value && set({ start: e.target.value })}
            />
            {state.errors.start && <p className="text-xs text-destructive">{state.errors.start}</p>}
          </div>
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
          {phase && onDelete && (
            <Button
              variant="ghost"
              className="text-destructive sm:mr-auto"
              onClick={() => {
                onDelete();
                onOpenChange(false);
              }}
            >
              Löschen
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            disabled={!state.valid || busy}
            onClick={() =>
              void run(async () => {
                await putWaterPhase(db, state.phase!, phase?.start ?? null);
                onOpenChange(false);
              })
            }
          >
            {phase ? 'Änderungen übernehmen' : 'Eintragen'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
