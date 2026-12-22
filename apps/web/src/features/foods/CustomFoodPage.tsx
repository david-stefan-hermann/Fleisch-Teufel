import { Callout } from '@/components/Callout';
import {
  ownPortions,
  portionKey,
  targetsForDate,
  uuidv7,
  type AiLabelResult,
  type CustomFood,
  type Food,
  type Portion,
} from '@ft/shared';
import {
  useBlocker,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
  type ShouldBlockFn,
} from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconAi, IconBarcode, IconDelete, IconEdit, IconLabel } from '@/components/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { BarcodeScanSheet } from '@/components/BarcodeScanSheet';
import { DiscardDialog } from '@/components/DiscardDialog';
import { LabelCaptureSheet } from '@/components/LabelCaptureSheet';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { NumberField } from '@/components/NumberField';
import { NotFoundPage } from '@/components/NotFoundPage';
import { HeadMenu } from '@/components/HeadMenu';
import { NutrientEditor } from '@/components/NutrientEditor';
import { Page, PageMeta, Section, SectionBody } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { ActionTile } from '@/components/ActionTile';
import { Button } from '@/components/ui/button';
import { Field, TextField } from '@/components/Field';
import { NameTitle } from '@/components/NameTitle';
import { RangeSwitch } from '@/components/RangeSwitch';
import { foodPin } from '@/db/pins';
import { saveCustomFood } from '@/db/portions';
import { deleteRecord, restoreRecord } from '@/db/write';
import { getFood, userPortions } from '@/foods/foodService';
import { useGoals, useToday } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useNameAsk } from '@/hooks/useNameAsk';
import { useSubmitting } from '@/hooks/useSubmitting';
import { useAiStatus } from '@/hooks/useAiStatus';
import { goBackOr } from '@/lib/history';
import { fmt2 } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  applyLabel,
  editNutrients,
  initFromFood,
  nutrientError,
  per100Of,
  putPortion,
  renamedForWeight,
  resetKcal,
  setField,
  setServing,
  switchBasis,
  waitsForServing,
  type BasisState,
  type FormCode,
} from './customFoodForm';
import { PortionDialog } from './PortionDialog';

/** How long a field filled from outside stays marked (matches `.field-flash`). */
const FLASH_MS = 1200;
const UNIT_OPTIONS = [
  { value: 'g', label: 'Gramm (fest)' },
  { value: 'ml', label: 'Milliliter (flüssig)' },
] as const;

export function CustomFoodPage() {
  const { id } = useParams({ from: '/authed/custom-food/$id' });
  const { copy } = useSearch({ from: '/authed/custom-food/$id' });
  const db = useDb();
  const isNew = id === 'new';
  const existing = useLiveQuery(
    async () => (isNew ? null : ((await db.customFoods.get(id)) ?? null)),
    [db, id, isNew],
  );
  // "Werte korrigieren" of a database product, or a food pasted on Mehr → Eigene Lebensmittel (any source,
  // own foods too): its values prefill the new own food. Only an Open Food Facts product brings its barcode.
  const template = useLiveQuery(
    async () => (isNew && copy ? await getFood(db, copy, { enrich: false }) : null),
    [db, isNew, copy],
  );
  // Portions added on the food page ("Eigene Portion") belong to the list, so they can be changed here too.
  const portionsOf = isNew ? copy : id;
  const added = useLiveQuery(async () => (portionsOf ? userPortions(db, portionsOf) : []), [db, portionsOf]);
  if (existing === undefined || template === undefined || added === undefined) return null;
  // An unknown or deleted own food is not found (never an empty "Anlegen" form, never revived by saving).
  if (!isNew && (!existing || existing.deleted))
    return <NotFoundPage title="Eigenes Lebensmittel" what="Lebensmittel nicht gefunden" />;
  return <CustomFoodForm key={existing?.id ?? 'new'} existing={existing} template={template} added={added} />;
}

function CustomFoodForm({
  existing,
  template,
  added,
}: {
  existing: CustomFood | null;
  template: Food | null;
  /** The person's own portions of the food (`foodPortions`). */
  added: (Portion & { id: string })[];
}) {
  const search = useSearch({ from: '/authed/custom-food/$id' });
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const goals = useGoals();
  const today = useToday();
  const isNew = existing === null;
  // The head pin pins the stored food at once (a record of `pins`, never the form, so leaving without
  // saving keeps it); a new food has none, as it has no trash (plan G).
  const headPin = usePinAction(usePinIndex())(existing ? foodPin(existing) : null);
  const toList = () => void navigate({ to: '/custom-foods', replace: true });
  const [name, setName] = useState(existing?.name ?? template?.name ?? search.name ?? '');
  const [brand, setBrand] = useState(existing?.brand ?? template?.brand ?? '');
  const [barcode, setBarcode] = useState(
    existing?.barcode ?? (template?.source === 'off' ? template.sourceId : null) ?? search.barcode ?? '',
  );
  const [unit, setUnit] = useState<'g' | 'ml'>(existing?.unit ?? template?.unit ?? 'g');
  const [basis, setBasis] = useState<BasisState>(() => ({
    mode: 'per100',
    servingGrams: null,
    nutrients: initFromFood(existing?.nutrients ?? template?.nutrients ?? null),
    base: null,
  }));
  const { mode, servingGrams, nutrients } = basis;
  const [portions, setPortions] = useState<Portion[]>(() => {
    const food = existing ?? template;
    return food ? ownPortions(food, added).map(({ label, grams }) => ({ label, grams })) : [];
  });
  // The records in the list as it opened: saving takes them over into the food.
  const [takenOver] = useState(() => (existing ? added.map((p) => p.id) : []));
  const [editing, setEditing] = useState<number | null>(null);
  const [newPortion, setNewPortion] = useState<{ label: string; grams: number | null }>({
    label: '',
    grams: null,
  });

  /**
   * Removes a portion from the form (saved with the food); the toast puts it back at its place. The
   * undo lives only as long as the form: leaving it (saved or not) closes those toasts, so "Rückgängig"
   * is never offered for a form that is gone.
   */
  const portionToasts = useRef(new Set<string | number>());
  useEffect(() => {
    const toasts = portionToasts.current;
    return () => {
      for (const t of toasts) notify.dismiss(t);
      toasts.clear();
    };
  }, []);
  function removePortion(index: number) {
    const removed = portions[index];
    if (!removed) return;
    setPortions((list) => list.filter((_, j) => j !== index));
    const toastId = notify.undo(`„${removed.label}“ gelöscht`, () => {
      portionToasts.current.delete(toastId);
      setPortions((list) => {
        // One added under its name meanwhile gives way.
        const rest = list.filter((p) => portionKey(p) !== portionKey(removed));
        return [...rest.slice(0, index), removed, ...rest.slice(index)];
      });
    });
    portionToasts.current.add(toastId);
  }
  const [touched, setTouched] = useState(false);
  const [scanning, setScanning] = useState(false);
  const ai = useAiStatus();
  // From the scan page ("Etikett fotografieren") the label camera opens right away, once.
  const [labelOpen, setLabelOpen] = useState(() => search.label === '1');
  const [filledFromLabel, setFilledFromLabel] = useState(false);
  /** The model's note on the label (what was missing), shown until saving. */
  const [labelNote, setLabelNote] = useState<string | null>(null);
  useEffect(() => {
    if (search.label) void navigate({ to: '.', search: (s) => ({ ...s, label: undefined }), replace: true });
  }, [search.label, navigate]);
  /** Fields filled from outside (scan) that flash once. */
  const [flash, setFlash] = useState<ReadonlySet<string>>(() => new Set());
  const flashFields = (fields: string[]) => {
    setFlash(new Set(fields));
    window.setTimeout(() => setFlash(new Set()), FLASH_MS);
  };

  // Editing: "Speichern" is active once something differs from what the form opened with.
  const formKey = JSON.stringify({
    name,
    brand,
    barcode,
    unit,
    mode,
    servingGrams,
    nutrients,
    portions,
    newPortion,
  });
  const [openedKey] = useState(formKey);
  const changed = formKey !== openedKey;
  const per100 = per100Of(basis);
  const barcodeClean = barcode.replace(/\D/g, '');
  // Another (not deleted) own food with this code: a hint only, saving stays allowed.
  const duplicate = useLiveQuery(
    async () =>
      barcodeClean
        ? ((await db.customFoods
            .where('barcode')
            .equals(barcodeClean)
            .filter((f) => !f.deleted && f.id !== existing?.id)
            .first()) ?? null)
        : null,
    [db, barcodeClean, existing?.id],
  );
  // The name is the page title (`NameTitle`); "Speichern" without one asks for it (`useNameAsk`, as the
  // meal and training editors), so it has no error line of its own.
  const named = name.trim().length > 0;
  const nameAsk = useNameAsk('Lebensmittel speichern');
  // A portion still in the fields is part of the form: saving takes it like the plus, half of one is refused.
  const newLabel = newPortion.label.trim();
  const newGrams = newPortion.grams !== null && newPortion.grams > 0 ? newPortion.grams : null;
  const typedPortion = newLabel && newGrams !== null ? { label: newLabel, grams: newGrams } : null;
  const errors = {
    portionLabel: !newLabel && newPortion.grams !== null ? 'Bezeichnung angeben' : null,
    portionGrams: newLabel && newGrams === null ? 'Menge angeben' : null,
    nutrients: nutrientError(nutrients),
    serving: mode === 'perPortion' && !per100 ? 'Portionsgröße angeben' : null,
    barcode:
      barcodeClean && (barcodeClean.length < 6 || barcodeClean.length > 14) ? '6 bis 14 Ziffern' : null,
  };
  const valid = !Object.values(errors).some(Boolean);

  // Leaving with changes asks first (like the meal and training editors); an untouched form, also a
  // prefilled new one, leaves without a question. Set right before leaving after a save or delete.
  const leaving = useRef(false);
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    // Dropping `?label=1` from the URL stays on the page.
    ({ current, next }) => !leaving.current && changed && next.pathname !== current.pathname,
    [changed],
  );
  const blocker = useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: false });
  const title = name.trim() || existing?.name || 'Neues Lebensmittel';

  function fillFromLabel(label: AiLabelResult, localBarcode: string | null) {
    const { next, changed } = applyLabel(
      { name, brand, barcode, unit, mode, servingGrams, portions, nutrients },
      label,
      localBarcode,
    );
    setName(next.name);
    setBrand(next.brand);
    setBarcode(next.barcode);
    setUnit(next.unit);
    setPortions(next.portions);
    setBasis({ mode: next.mode, servingGrams: next.servingGrams, nutrients: next.nutrients, base: null });
    setLabelNote(label.notes);
    setLabelOpen(false);
    setFilledFromLabel(true);
    flashFields(changed);
    notify.success('Vom Etikett übernommen, bitte prüfen');
  }

  const { busy: saving, run, active } = useSubmitting();
  /**
   * Writes the food; null when the form holds a refused value (its error shows at the field). `foodName`:
   * the name just given in the dialog (the state follows a render later).
   */
  async function persist(foodName: string = name): Promise<CustomFood | null> {
    setTouched(true);
    if (!valid || !per100 || !foodName.trim()) return null;
    const allPortions = typedPortion ? putPortion(portions, typedPortion) : [...portions];
    if (mode === 'perPortion' && servingGrams && !allPortions.some((p) => p.grams === servingGrams)) {
      allPortions.unshift({ label: `Portion (${fmt2(servingGrams)} ${unit})`, grams: servingGrams });
    }
    const id = existing?.id ?? uuidv7();
    const fields = {
      name: foodName.trim(),
      brand: brand.trim() || null,
      barcode: barcodeClean || null,
      unit,
      // All ten values; kJ and sodium are already derived where they were not typed.
      nutrients: per100,
      portions: allPortions,
    };
    const record = await saveCustomFood(db, id, fields, takenOver);
    notify.success(`„${record.name}“ gespeichert`);
    leaving.current = true;
    return record;
  }

  async function save(foodName: string = name) {
    const record = await persist(foodName);
    if (!record) return;
    // "Speichern und eintragen" opens the new food's page; everything else closes the editor.
    if (isNew && search.date !== undefined) {
      await navigate({
        to: '/food/$foodId',
        params: { foodId: record.id },
        search: {
          date: search.date,
          meal: search.meal ?? 0,
          dm: search.dm,
          mn: search.mn,
          ...(search.into ? { into: search.into } : {}),
        },
        replace: true,
      });
    } else {
      goBackOr(router.history, 1, toList);
    }
  }

  /**
   * "Speichern": a refused value shows its error first; a food without a name then asks for it, else it
   * saves.
   */
  const submit = () => {
    if (!valid || !per100) setTouched(true);
    else if (!named) nameAsk.ask();
    else void run(() => save(), 'save');
  };

  return (
    <Page
      title="Eigenes Lebensmittel"
      docTitle={title}
      back="/custom-foods"
      withTabBar={false}
      footer={
        <Button
          size="lg"
          type="submit"
          form="custom-food"
          disabled={(!isNew && !changed) || saving}
          busy={active === 'save'}
        >
          {isNew ? (search.date !== undefined ? 'Speichern und eintragen' : 'Speichern') : 'Speichern'}
        </Button>
      }
      actions={
        existing && (
          <HeadMenu
            label={`Aktionen für ${name.trim() || existing.name}`}
            size="page"
            items={[
              headPin && { kind: 'pin', pin: headPin },
              {
                kind: 'destructive',
                label: 'Lebensmittel löschen',
                disabled: saving,
                onSelect: async () => {
                  await deleteRecord(db, 'customFoods', existing.id);
                  notify.undo(
                    `„${existing.name}“ gelöscht`,
                    () => void restoreRecord(db, 'customFoods', existing.id),
                  );
                  leaving.current = true;
                  // From the food page back past it (it would show the deleted food), else to the list.
                  goBackOr(router.history, search.from === 'food' ? 2 : 1, toList);
                },
              },
            ]}
          />
        )
      }
    >
      <NameTitle
        name={name}
        empty="Neues Lebensmittel"
        maxLength={200}
        placeholder="z. B. Omas Apfelkuchen…"
        {...nameAsk.title}
        onRename={async (next) => {
          setName(next);
          // "Speichern" asked for the name: it saves now, with the name just given.
          if (nameAsk.asking) await run(() => save(next), 'save');
        }}
      />

      <form
        id="custom-food"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {template && <PageMeta badges={<Badge variant="secondary">Kopie von „{template.name}“</Badge>} />}
        {ai !== 'loading' && ai !== 'off' && (
          <LabelEntry
            compact={!isNew || filledFromLabel || template !== null}
            offline={ai === 'offline'}
            onOpen={() => setLabelOpen(true)}
          />
        )}
        <Section>
          <SectionBody>
            <TextField
              id="cf-brand"
              label="Marke (optional)"
              maxLength={200}
              value={brand}
              onChange={setBrand}
              highlight={flash.has('brand')}
            />
            {/* 13 digits and the scan button do not fit half a row, so the field has its own. */}
            <div className="flex items-start gap-2">
              <TextField
                id="cf-barcode"
                label="Barcode (optional)"
                className="flex-1"
                inputMode="numeric"
                value={barcode}
                onChange={setBarcode}
                error={errors.barcode}
                hint={duplicate ? `Schon bei „${duplicate.name}“ hinterlegt` : undefined}
                highlight={flash.has('barcode')}
              />
              {/* Lines up with the input under the 14 px label (label plus gap-1.5). */}
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="Barcode scannen"
                className="mt-5"
                onClick={() => setScanning(true)}
              >
                <IconBarcode className="size-5" aria-hidden />
              </Button>
            </div>
            <Field label="Einheit">
              {(labelId) => (
                <RangeSwitch
                  aria-labelledby={labelId}
                  options={UNIT_OPTIONS}
                  value={unit}
                  onChange={setUnit}
                  className={cn(flash.has('unit') && 'field-flash')}
                />
              )}
            </Field>
          </SectionBody>
        </Section>

        {labelNote && (
          <Callout className="mb-4" icon={<IconAi className="text-muted-foreground" />}>
            {labelNote}
          </Callout>
        )}
        <Section title="Nährwerte">
          <SectionBody>
            <Field label="Angaben">
              {(labelId) => (
                <RangeSwitch
                  aria-labelledby={labelId}
                  options={[
                    { value: 'per100', label: `pro 100 ${unit}` },
                    { value: 'perPortion', label: 'pro Portion' },
                  ]}
                  value={mode}
                  onChange={(m) => setBasis((s) => switchBasis(s, m))}
                  className={cn(flash.has('mode') && 'field-flash')}
                />
              )}
            </Field>
            {mode === 'perPortion' && (
              <NumberField
                label="Portionsgröße"
                unit={unit}
                value={servingGrams}
                onValueChange={(g) => setBasis((s) => setServing(s, g))}
                error={touched ? errors.serving : null}
                highlight={flash.has('servingGrams')}
              />
            )}
            {!waitsForServing(basis) && (
              <NutrientEditor
                idPrefix="cf"
                state={nutrients}
                onChange={(code, v) => setBasis((s) => editNutrients(s, (n) => setField(n, code, v)))}
                onResetKcal={() => setBasis((s) => editNutrients(s, resetKcal))}
                targets={targetsForDate(goals ?? [], today)}
                error={touched ? errors.nutrients : null}
                defaultMicrosOpen={!isNew}
                highlighted={flash as ReadonlySet<FormCode>}
              />
            )}
          </SectionBody>
        </Section>

        <Section title="Portionen">
          <ItemList label="Portionen">
            {portions.map((p, i) => (
              <ItemRow
                key={`${p.label}-${i}`}
                title={p.label}
                value={{ value: fmt2(p.grams), unit }}
                onOpen={() => setEditing(i)}
                openIcon={<IconEdit className="size-5 text-muted-foreground" aria-hidden />}
                trailing={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    aria-label={`„${p.label}“ löschen`}
                    onClick={() => removePortion(i)}
                  >
                    <IconDelete className="size-5 text-destructive" aria-hidden />
                  </Button>
                }
              />
            ))}
          </ItemList>
          <SectionBody className="gap-3">
            <div className="flex items-start gap-2">
              <TextField
                id="cf-portion"
                label="Bezeichnung"
                className="flex-1"
                maxLength={80}
                placeholder="z. B. Scheibe…"
                value={newPortion.label}
                onChange={(label) => setNewPortion({ ...newPortion, label })}
                error={touched ? errors.portionLabel : null}
              />
              <NumberField
                className="w-28"
                label="Menge"
                unit={unit}
                value={newPortion.grams}
                onValueChange={(g) => setNewPortion({ ...newPortion, grams: g })}
                error={touched ? errors.portionGrams : null}
              />
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="Portion speichern"
                className="mt-5"
                disabled={!typedPortion}
                onClick={() => {
                  if (typedPortion) setPortions(putPortion(portions, typedPortion));
                  setNewPortion({ label: '', grams: null });
                }}
              >
                <IconAdd aria-hidden />
              </Button>
            </div>
          </SectionBody>
        </Section>
      </form>
      <PortionDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        unit={unit}
        portion={editing === null ? null : portions[editing]}
        confirm="Übernehmen"
        onSave={(portion) => {
          const before = editing === null ? undefined : portions[editing];
          if (before) setPortions(putPortion(portions, renamedForWeight(before, portion), editing!));
        }}
      />
      {labelOpen && <LabelCaptureSheet onResult={fillFromLabel} onClose={() => setLabelOpen(false)} />}
      {scanning && (
        <BarcodeScanSheet
          onClose={() => setScanning(false)}
          onDetected={(code) => {
            setScanning(false);
            setBarcode(code);
            flashFields(['barcode']);
            notify.success('Barcode übernommen');
          }}
        />
      )}
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name={title}
        onKeepEditing={() => blocker.reset?.()}
        canSave={valid && named && per100 !== null}
        onDiscard={() => blocker.proceed?.()}
        onSave={async () => {
          if (await persist()) blocker.proceed?.();
          else blocker.reset?.();
        }}
      />
    </Page>
  );
}

/**
 * Entry to "Etikett fotografieren": a tile on a new food, a small button when editing (or after a
 * first fill). Offline it is disabled ("Nur online"); without AI on the server the page hides it.
 */
function LabelEntry({
  compact,
  offline,
  onOpen,
}: {
  compact: boolean;
  offline: boolean;
  onOpen: () => void;
}) {
  if (compact)
    return (
      <Button type="button" variant="outline" className="mb-4 w-full" disabled={offline} onClick={onOpen}>
        <IconLabel className="text-primary" aria-hidden />
        {offline ? 'Vom Etikett neu ausfüllen (nur online)' : 'Vom Etikett neu ausfüllen'}
      </Button>
    );
  return (
    <ActionTile
      orientation="horizontal"
      icon={<IconLabel aria-hidden />}
      label="Etikett fotografieren"
      detail={offline ? 'Nur online' : 'Name, Barcode und Nährwerte per KI ausfüllen'}
      disabled={offline}
      onClick={onOpen}
      className="mb-4"
    />
  );
}
