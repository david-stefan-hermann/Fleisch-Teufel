import { useHasCamera } from '@/hooks/useHasCamera';
import { Callout } from '@/components/Callout';
import { targetsForDate, type AiLabelResult, type CustomFood } from '@ft/shared';
import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  IconAdd,
  IconAi,
  IconBarcode,
  IconDelete,
  IconEdit,
  IconLabel,
  IconLibrary,
} from '@/components/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifySaved } from '@/lib/notifyChanged';
import { notifyDeleted } from '@/lib/notifyDeleted';
import { useDb } from '@/app/session';
import { BarcodeScanSheet } from '@/components/BarcodeScanSheet';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { FileDrop } from '@/components/FileDrop';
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
import {
  draftFromFood,
  foodDrafts,
  isFoodDirty,
  newFoodPlaceholder,
  readOwnFood,
  saveFoodDraft,
  startNewFood,
  withReturned,
  type BasisState,
  type FoodDraft,
  type FormCode,
  type OwnFood,
} from '@/db/foodDraft';
import { foodPin } from '@/db/pins';
import { deleteRecord } from '@/db/write';
import { getFood, userPortions } from '@/foods/foodService';
import { useGoals, useToday } from '@/hooks/data';
import { useDraftLeave } from '@/hooks/useDraftLeave';
import { useDraftForm, useEditorDraft, type EditorFormProps, type EditorKind } from '@/hooks/useEditorDraft';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useNameAsk } from '@/hooks/useNameAsk';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useSubmitting } from '@/hooks/useSubmitting';
import { useAiStatus } from '@/hooks/useAiStatus';
import { errorMessage } from '@/lib/api';
import { goBackOr } from '@/lib/history';
import { fmt2 } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  applyLabel,
  editNutrients,
  foodStart,
  nutrientError,
  per100Of,
  putPortion,
  renamedForWeight,
  resetKcal,
  setField,
  setServing,
  switchBasis,
  waitsForServing,
} from './customFoodForm';
import { PortionDialog } from './PortionDialog';

/** How long a field filled from outside stays marked (matches `.field-flash`). */
const FLASH_MS = 1200;
const UNIT_OPTIONS = [
  { value: 'g', label: 'Gramm (fest)' },
  { value: 'ml', label: 'Milliliter (flüssig)' },
] as const;

/** The own food editor for the shared draft hooks. */
const foodEditor: EditorKind<OwnFood, FoodDraft> = {
  drafts: foodDrafts,
  tables: (db) => [db.customFoods, db.foodPortions],
  stored: readOwnFood,
  start: (food) => draftFromFood(food, foodStart(food, food.added)),
  isDirty: (draft, food) => isFoodDirty(draft, draft.pasted ?? foodStart(food, food.added)),
  version: (food) => String(food.updatedAt),
};

/**
 * The editor of an own food, also of a new one that has only its draft. `/custom-food/new` is the entry of
 * every link to a new food (`NewFood`).
 */
export function CustomFoodPage() {
  const { id } = useParams({ from: '/authed/custom-food/$id' });
  return id === 'new' ? <NewFood /> : <OwnFoodPage key={id} id={id} />;
}

/**
 * Starts the draft of a new food from the URL (name or barcode of the search, a copy) and goes on to its
 * editor in place, so a reload there opens the draft.
 */
function NewFood() {
  const { copy, name, barcode, ...rest } = useSearch({ from: '/authed/custom-food/$id' });
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  // One draft, also when the effect runs twice.
  const started = useRef<Promise<string> | null>(null);
  useEffect(() => {
    let gone = false;
    started.current ??= (async () => {
      // "Werte korrigieren" of a database product, or a food pasted on Mehr → Eigene Lebensmittel (any source,
      // own foods too): its values and portions. Only an Open Food Facts product brings its barcode.
      const source = copy ? await getFood(db, copy, { enrich: false }) : null;
      const start = foodStart(
        source && { ...source, barcode: source.source === 'off' ? source.sourceId : null },
        source ? await userPortions(db, source.id) : [],
      );
      return startNewFood(
        db,
        { ...start, name: start.name || (name ?? ''), barcode: start.barcode || (barcode ?? '') },
        source?.name,
      );
    })();
    started.current.then(
      (id) => {
        if (!gone) void navigate({ to: '/custom-food/$id', params: { id }, search: rest, replace: true });
      },
      (e: unknown) => {
        if (gone) return;
        notify.error(errorMessage(e));
        goBackOr(router.history, 1, () => void navigate({ to: '/custom-foods', replace: true }));
      },
    );
    return () => {
      gone = true;
    };
  });
  return null;
}

function OwnFoodPage({ id }: { id: string }) {
  const db = useDb();
  const read = useLiveQuery(
    () =>
      db.transaction('r', [db.customFoods, db.foodPortions, db.kv], async () => ({
        food: await readOwnFood(db, id),
        isNew: (await foodDrafts.read(db, id))?.isNew === true,
      })),
    [db, id],
  );
  if (!read) return null;
  if (!read.food && read.isNew) return <CustomFoodEditor food={newFoodPlaceholder(id)} />;
  // An unknown or deleted own food is not found (never an empty form, never revived by saving).
  if (!read.food || read.food.deleted)
    return <NotFoundPage title="Eigenes Lebensmittel" what="Lebensmittel nicht gefunden" />;
  return <CustomFoodEditor food={read.food} />;
}

function CustomFoodEditor({ food }: { food: OwnFood }) {
  const editor = useEditorDraft(foodEditor, food.id, food);
  if (!editor) return null;
  const { key, ...form } = editor;
  return <CustomFoodForm key={key} {...form} />;
}

function CustomFoodForm({ record: food, initial, conflict }: EditorFormProps<OwnFood, FoodDraft>) {
  const hasCamera = useHasCamera();
  const search = useSearch({ from: '/authed/custom-food/$id' });
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const goals = useGoals();
  const today = useToday();
  const { draft, commit } = useDraftForm(foodEditor, initial, food);
  const { name, brand, barcode, unit, basis, portions, newPortion, labelNote } = draft;
  const { mode, servingGrams, nutrients } = basis;
  const isNew = draft.isNew === true;
  const dirty = foodEditor.isDirty(draft, food);
  const setBasis = (change: (s: BasisState) => BasisState) => commit({ basis: change(basis) });
  // The head pin pins the stored food at once (a record of `pins`, never the draft, so leaving without
  // saving keeps it); a new food has none, as it has no trash (plan G).
  const headPin = usePinAction(usePinIndex())(isNew ? null : foodPin(food));
  const toList = () => void navigate({ to: '/custom-foods', replace: true });
  const [editing, setEditing] = useState<number | null>(null);
  // The trash of a portion: gone at once, "Rückgängig" puts it back at its place.
  const parts = useRemoveWithUndo(portions, (list) => commit({ portions: withReturned(portions, list) }));
  const [touched, setTouched] = useState(false);
  const [scanning, setScanning] = useState(false);
  const ai = useAiStatus();
  // From the scan page ("Etikett fotografieren") the label camera opens right away, once.
  const [labelOpen, setLabelOpen] = useState(() => search.label === '1');
  useEffect(() => {
    if (search.label)
      void navigate({
        to: '.',
        search: (s) => ({ ...s, label: undefined }),
        replace: true,
        ignoreBlocker: true,
      });
  }, [search.label, navigate]);
  /** Fields filled from outside (scan) that flash once. */
  const [flash, setFlash] = useState<ReadonlySet<string>>(() => new Set());
  const flashFields = (fields: string[]) => {
    setFlash(new Set(fields));
    window.setTimeout(() => setFlash(new Set()), FLASH_MS);
  };

  const per100 = per100Of(basis);
  const barcodeClean = barcode.replace(/\D/g, '');
  // Another (not deleted) own food with this code: a hint only, saving stays allowed.
  const duplicate = useLiveQuery(
    async () =>
      barcodeClean
        ? ((await db.customFoods
            .where('barcode')
            .equals(barcodeClean)
            .filter((f) => !f.deleted && f.id !== food.id)
            .first()) ?? null)
        : null,
    [db, barcodeClean, food.id],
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

  const title = name.trim() || food.name || 'Neues Lebensmittel';

  function fillFromLabel(label: AiLabelResult, localBarcode: string | null) {
    const { next, changed } = applyLabel(
      { name, brand, barcode, unit, mode, servingGrams, portions, nutrients },
      label,
      localBarcode,
    );
    commit({
      name: next.name,
      brand: next.brand,
      barcode: next.barcode,
      unit: next.unit,
      portions: next.portions,
      basis: {
        mode: next.mode,
        servingGrams: next.servingGrams,
        nutrients: next.nutrients,
        base: null,
      },
      labelNote: label.notes,
      fromLabel: true,
    });
    setLabelOpen(false);
    flashFields(changed);
    notify.success('Vom Etikett übernommen, bitte prüfen');
  }

  const { busy: saving, run, active } = useSubmitting();
  /**
   * Writes the food; null when the form holds a refused value (its error shows at the field) or the food is
   * gone. `foodName`: the name just given in the dialog (the draft follows a render later).
   */
  async function persist(foodName: string = name): Promise<CustomFood | null> {
    setTouched(true);
    if (!valid || !per100 || !foodName.trim()) return null;
    const allPortions = typedPortion ? putPortion(portions, typedPortion) : [...portions];
    if (mode === 'perPortion' && servingGrams && !allPortions.some((p) => p.grams === servingGrams)) {
      allPortions.unshift({ label: `Portion (${fmt2(servingGrams)} ${unit})`, grams: servingGrams });
    }
    const fields = {
      name: foodName.trim(),
      brand: brand.trim() || null,
      barcode: barcodeClean || null,
      unit,
      // All ten values; kJ and sodium are already derived where they were not typed.
      nutrients: per100,
      portions: allPortions,
    };
    const saved = await saveFoodDraft(db, draft, fields);
    if (!saved) {
      notify.error('Das Lebensmittel gibt es nicht mehr');
      return null;
    }
    notifySaved(db, saved.record.name, saved.change);
    return saved.record;
  }

  const clear = useCallback(() => foodDrafts.clear(db, food.id), [db, food.id]);
  const { leave, dialog } = useDraftLeave({
    dirty,
    isNew,
    clear,
    save: async () => (await persist()) !== null,
    onLeave: parts.dismiss,
  });

  async function save(foodName: string = name) {
    const record = await persist(foodName);
    if (!record) return;
    leave();
    parts.dismiss();
    // "Speichern und eintragen" / "Speichern und hinzufügen" opens the new food's page; everything else
    // closes the editor.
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

  async function remove() {
    await deleteRecord(db, 'customFoods', food.id);
    await clear();
    parts.dismiss();
    notifyDeleted(db, 'customFoods', food);
    leave();
    // From the food page back past it (it would show the deleted food), else to the list.
    goBackOr(router.history, search.from === 'food' ? 2 : 1, toList);
  }

  const logs = isNew && search.date !== undefined;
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
          disabled={(!isNew && !dirty) || saving}
          busy={active === 'save'}
        >
          {!logs ? 'Speichern' : search.into ? 'Speichern und hinzufügen' : 'Speichern und eintragen'}
        </Button>
      }
      actions={
        !isNew && (
          <HeadMenu
            label={`Aktionen für ${title}`}
            size="page"
            items={[
              headPin && { kind: 'pin', pin: headPin },
              {
                kind: 'destructive',
                label: 'Lebensmittel löschen',
                disabled: saving,
                onSelect: remove,
              },
            ]}
          />
        )
      }
    >
      <NameTitle
        name={name.trim() || food.name}
        empty="Neues Lebensmittel"
        maxLength={200}
        placeholder="z. B. Omas Apfelkuchen…"
        {...nameAsk.title}
        onRename={async (next) => {
          commit({ name: next });
          // "Speichern" asked for the name: it saves now, with the name just given.
          if (nameAsk.asking) await run(() => save(next), 'save');
        }}
      />

      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <form
        id="custom-food"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {draft.copyOf !== undefined && (
          <PageMeta badges={<Badge variant="secondary">Kopie von „{draft.copyOf}“</Badge>} />
        )}
        {ai !== 'loading' && ai !== 'off' && (
          <>
            <FileDrop multiple disabled={ai === 'offline'} opens={() => setLabelOpen(true)} />
            <LabelEntry
              compact={!isNew || draft.fromLabel === true || draft.copyOf !== undefined}
              offline={ai === 'offline'}
              onOpen={() => setLabelOpen(true)}
            />
          </>
        )}
        <Section>
          <SectionBody>
            <TextField
              id="cf-brand"
              label="Marke (optional)"
              maxLength={200}
              value={brand}
              onChange={(brand) => commit({ brand })}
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
                onChange={(barcode) => commit({ barcode })}
                error={errors.barcode}
                hint={duplicate ? `Schon bei „${duplicate.name}“ hinterlegt` : undefined}
                highlight={flash.has('barcode')}
              />
              {/* Lines up with the input under the 14 px label (label plus gap-1.5). */}
              {hasCamera && (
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
              )}
            </div>
            <Field label="Einheit">
              {(labelId) => (
                <RangeSwitch
                  aria-labelledby={labelId}
                  options={UNIT_OPTIONS}
                  value={unit}
                  onChange={(unit) => commit({ unit })}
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
                    onClick={() => parts.remove(i, p.label)}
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
                onChange={(label) => commit({ newPortion: { ...newPortion, label } })}
                error={touched ? errors.portionLabel : null}
              />
              <NumberField
                className="w-28"
                label="Menge"
                unit={unit}
                value={newPortion.grams}
                onValueChange={(g) => commit({ newPortion: { ...newPortion, grams: g } })}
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
                  if (typedPortion)
                    commit({
                      portions: putPortion(portions, typedPortion),
                      newPortion: { label: '', grams: null },
                    });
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
          if (before) commit({ portions: putPortion(portions, renamedForWeight(before, portion), editing!) });
        }}
      />
      {labelOpen && <LabelCaptureSheet onResult={fillFromLabel} onClose={() => setLabelOpen(false)} />}
      {scanning && (
        <BarcodeScanSheet
          onClose={() => setScanning(false)}
          onDetected={(code) => {
            setScanning(false);
            commit({ barcode: code });
            flashFields(['barcode']);
            notify.success('Barcode übernommen');
          }}
        />
      )}
      <DiscardDialog {...dialog} name={title} canSave={valid && named && per100 !== null} />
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
  const hasCamera = useHasCamera();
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
      icon={hasCamera ? <IconLabel aria-hidden /> : <IconLibrary aria-hidden />}
      label={hasCamera ? 'Etikett fotografieren' : 'Etikett aus Mediathek'}
      detail={offline && 'Nur online'}
      disabled={offline}
      onClick={onOpen}
      className="mb-4"
    />
  );
}
