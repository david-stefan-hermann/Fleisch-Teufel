import { useState, type ReactNode } from 'react';
import { TextField } from '@/components/Field';
import { IconDelete, IconEdit, IconLocked } from '@/components/icons';
import { ItemRow } from '@/components/ItemRow';
import { useOpenCount } from '@/components/NameDialog';
import { EmptyState, Page, Section } from '@/components/Page';
import { DashedAddButton, TextLink } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSubmitting } from '@/hooks/useSubmitting';
import { errorMessage } from '@/lib/api';
import { isComposingKey } from '@/lib/keys';
import { notify } from '@/lib/notify';

/**
 * A message why a change was refused; nothing = done. A refused new name stands under the field of the
 * add dialog (which stays open), a refused undo is an error toast.
 */
export type Refusal = string | null | undefined | void;

/**
 * What a rename answers: a message refuses the name (shown under the field, the dialog stays open), a
 * function is the undo (toast "Umbenannt" with "Rückgängig"), nothing = done (a plain toast).
 */
export type RenameAnswer = Refusal | (() => Promise<Refusal>);

/** What one list of names can do; each part is optional and changes nothing else of the look. */
export interface NameListProps {
  /** The noun that names the list, the add button and the add dialog ("Pose", "Mahlzeit", "Name"). */
  noun: string;
  names: readonly string[];
  /** A second line per row. The two settings pages use none, so their rows look the same. */
  subtitle?: (name: string, index: number) => ReactNode;
  maxLength: number;
  /**
   * Renames row `index`; called only with a changed, non-empty name. The list toasts "Umbenannt" (with
   * "Rückgängig" when the answer is an undo); a message refuses the name under the field.
   */
  onRename?: (index: number, name: string) => Promise<RenameAnswer>;
  /**
   * Removes the name and returns how to put it back (for the undo toast); null = nothing removed.
   * The undo may answer a message (e.g. the list is full again): it is shown as an error.
   */
  onRemove?: (name: string) => Promise<(() => Promise<Refusal>) | null>;
  /**
   * Adds a name. A message refuses it: it stands under the field like a refused rename, the dialog stays
   * open with the name (typing clears the message).
   */
  onAdd?: (name: string) => Promise<Refusal>;
  /** The list has reached its maximum: the add button is disabled. */
  full?: boolean;
  /**
   * The first `fixed` names are the standard ones: renamed (`onRename`), never deleted; the names after
   * them are the person's own: renamed and deleted. Without it every row takes what `onRename` and
   * `onRemove` offer.
   */
  fixed?: number;
  /** "Standard-… wiederherstellen" right under the list, above the add button (only while something differs). */
  reset?: { label: string; onReset: () => void };
  /** Shown while `names` is empty ("Keine <Plural>"). */
  empty: string;
  /** The title of the add dialog when "Neue <noun>" is wrong German ("Neuer Name"). */
  addTitle?: string;
}

/**
 * A list of names that is renamed, deleted (with undo) and added to, each change saved at once. It
 * has no card of its own: a settings page takes `EditableNamesPage`, which puts it into its card.
 * Without `onRename` a row cannot be renamed, without `onRemove` not deleted, without `onAdd` nothing
 * is added; `fixed` splits the list into standard rows (rename only) and own rows (rename and delete).
 * No reordering.
 *
 * Every row is 56 px and the button that opens the rename dialog ("Umbenennen": one knows what one
 * renames), the grey pencil its sign. A name that can be deleted has the red trash right of the pencil
 * (at once with undo) and is swiped away too (`ItemRow onDelete`, the same undo). Two columns: the trash
 * stands on the end line of the rows (`RowEnd`), the pencil one column left of it on every row, also on
 * a standard name, which shows the grey lock in the trash's place (`ItemRow trailingSign`: a sign, not
 * a button, a tap on it renames like the rest of the row; screen readers hear ", kann nicht gelöscht
 * werden" after the name). Only a list that deletes nothing has its pencils on the end line. A list without `onRename` has the trash alone.
 * Adding and renaming share one form (`NameForm`), so a refused name looks the same in both.
 */
export function EditableNameList({
  noun,
  names,
  subtitle,
  maxLength,
  onRename,
  onRemove,
  onAdd,
  full = false,
  fixed,
  reset,
  empty,
  addTitle = `Neue ${noun}`,
}: NameListProps) {
  const [renaming, setRenaming] = useState<{ index: number; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  // A new add form per opening starts empty; closing keeps it while it fades.
  const addOpening = useOpenCount(adding);

  async function remove(name: string) {
    const restore = await onRemove?.(name);
    if (!restore) return;
    notify.undo(`„${name}“ gelöscht`, () => {
      restore().then(
        (message) => typeof message === 'string' && notify.error(message),
        (e: unknown) => notify.error(errorMessage(e)),
      );
    });
  }

  /** Standard names (the first `fixed`) are never deleted. */
  const removable = (index: number) => onRemove !== undefined && (fixed === undefined || index >= fixed);

  return (
    <>
      {names.length === 0 ? (
        <EmptyState compact title={empty} className="pt-0" />
      ) : (
        <ul role="list" className="divide-y divide-border/70" aria-label={noun}>
          {names.map((name, i) => {
            const deletable = removable(i);
            return (
              <ItemRow
                // Standard meal names may repeat ("Snack" twice): the index keeps the keys apart.
                key={`${i}:${name}`}
                title={name}
                subtitle={subtitle?.(name, i)}
                onOpen={onRename && (() => setRenaming({ index: i, name }))}
                openIcon={<IconEdit className="size-5 text-muted-foreground" aria-hidden />}
                // A list that deletes keeps the trash's column on every row, so the pencils line up:
                // a name that cannot be deleted shows the lock there.
                trailingSign={
                  onRemove !== undefined &&
                  !deletable && (
                    <>
                      <IconLocked className="size-5 text-muted-foreground" aria-hidden />
                      <span className="sr-only">, kann nicht gelöscht werden</span>
                    </>
                  )
                }
                onDelete={deletable ? () => void remove(name) : undefined}
                trailing={
                  deletable && (
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label={`„${name}“ löschen`}
                      onClick={() => void remove(name)}
                    >
                      <IconDelete className="size-5 text-destructive" aria-hidden />
                    </Button>
                  )
                }
              />
            );
          })}
        </ul>
      )}
      {reset && (
        // 12 px around the link: its 44 px area stays off the last row and the add button.
        <div className="px-4 pt-3">
          <TextLink tone="quiet" onClick={reset.onReset}>
            {reset.label}
          </TextLink>
        </div>
      )}
      {onAdd && (
        <div className={reset ? 'p-4 pt-3' : 'p-4 pt-2'}>
          <DashedAddButton disabled={full} onClick={() => setAdding(true)}>
            {noun} hinzufügen
          </DashedAddButton>
        </div>
      )}
      {onRename && (
        <Dialog open={renaming !== null} onOpenChange={(open) => !open && setRenaming(null)}>
          <DialogContent>
            {/* A new form per row starts again from that row's name. */}
            <NameForm
              key={renaming ? renaming.index : 'closed'}
              title="Umbenennen"
              name={renaming?.name ?? ''}
              maxLength={maxLength}
              onClose={() => setRenaming(null)}
              onSubmit={async (name) => {
                if (!renaming) return null;
                // The list may have changed meanwhile (sync, another card): an own name is found by its name.
                const { index, name: was } = renaming;
                const standard = fixed !== undefined && index < fixed;
                const at = standard || names[index] === was ? index : names.indexOf(was);
                if (at < 0) return `„${was}“ gibt es nicht mehr`;
                if (name === names[at]) return null;
                const answer = await onRename(at, name);
                if (typeof answer === 'string' && answer) return answer;
                if (typeof answer === 'function') {
                  notify.undo('Umbenannt', () => {
                    answer().then(
                      (message) => typeof message === 'string' && notify.error(message),
                      (e: unknown) => notify.error(errorMessage(e)),
                    );
                  });
                } else notify.success('Umbenannt');
                return null;
              }}
            />
          </DialogContent>
        </Dialog>
      )}
      {onAdd && (
        <Dialog open={adding} onOpenChange={setAdding}>
          <DialogContent>
            <NameForm
              key={addOpening}
              title={addTitle}
              name=""
              maxLength={maxLength}
              onClose={() => setAdding(false)}
              onSubmit={async (name) => {
                const message = await onAdd(name);
                return typeof message === 'string' && message ? message : null;
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/**
 * The one form of the add and the rename dialog: the name field (a refused name says why under it,
 * typing clears it), "Abbrechen" and "Speichern". Deleting is the row's (its trash and its swipe).
 */
function NameForm({
  title,
  name: initial,
  maxLength,
  onSubmit,
  onClose,
}: {
  title: string;
  name: string;
  maxLength: number;
  /** Answers a message when the name is refused (the dialog stays open), else null. */
  onSubmit: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmitting();
  const valid = name.trim().length > 0;
  const confirm = () => {
    if (!valid) return;
    void run(async () => {
      const message = await onSubmit(name.trim());
      if (message) setError(message);
      else onClose();
    });
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <TextField
          label="Name"
          value={name}
          error={error}
          maxLength={maxLength}
          autoFocus
          onChange={(value) => {
            setName(value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            // Enter that only confirms a word of the input method is not a submit.
            if (!isComposingKey(e)) confirm();
          }}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!valid} busy={busy} onClick={confirm}>
          Speichern
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * A settings page that edits one list of names (Mehr → Posen, Mehr → Mahlzeiten-Namen): the one place
 * that lays such a page out, so the two can only differ by their data. One card titled like the page
 * holds the one list: rows, the reset under them where defaults exist, the add button at the foot; no
 * footer (every change is saved at once).
 */
export function EditableNamesPage({
  title,
  back = '/more',
  ...list
}: NameListProps & { title: string; back?: string }) {
  return (
    <Page title={title} back={back} withTabBar={false}>
      <Section title={title}>
        <EditableNameList {...list} />
      </Section>
    </Page>
  );
}
