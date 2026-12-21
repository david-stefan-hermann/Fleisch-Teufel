import { sameMealName } from '@ft/shared';
import { Fragment, useState, type ReactNode } from 'react';
import { IconAdd, IconEdit } from '@/components/icons';
import { NameDialog } from '@/components/NameDialog';
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { useSettings } from '@/hooks/data';
import { mealNameChoices } from '@/lib/meals';
import { notify } from '@/lib/notify';

/**
 * The names a diary meal can get, as items of a `DropdownMenuContent`: the standard names, a separator, the
 * own names of the settings (`customMealNames`), a separator, "Eigener Name" (`onOwnName` opens the dialog
 * of `useOwnMealName`). The one list of names: the name picker of a diary meal (`MealNameMenu`) and the new
 * meals of the target picker (`HeaderMealPicker`) show the same names in the same order.
 *
 * - `checked`: the name shown as chosen.
 * - `hide`: names not offered (the target picker: the names the day's meals have).
 * - `first`: put before the standard names when it is none of the listed ones (the automatic name).
 * - `adds`: every name begins a new meal (the plus before it).
 */
export function MealNameItems({
  checked,
  hide,
  first,
  adds = false,
  disabled,
  onPick,
  onOwnName,
}: {
  checked?: string | null;
  hide?: readonly string[];
  first?: string;
  adds?: boolean;
  disabled?: boolean;
  onPick: (name: string) => void;
  onOwnName: () => void;
}) {
  const settings = useSettings() ?? DEFAULT_SETTINGS;
  const { standard, own } = mealNameChoices(settings, { hide, first });
  const option = (name: string) => (
    <DropdownMenuCheckboxItem
      key={name}
      checked={!!checked && sameMealName(name, checked)}
      disabled={disabled}
      onSelect={() => onPick(name)}
    >
      {adds && <IconAdd aria-hidden />}
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </DropdownMenuCheckboxItem>
  );
  const groups: ReactNode[][] = [standard.map(option), own.map(option)].filter((g) => g.length > 0);
  return (
    <>
      {groups.map((items, i) => (
        <Fragment key={i}>
          {items}
          <DropdownMenuSeparator />
        </Fragment>
      ))}
      <DropdownMenuItem disabled={disabled} onSelect={onOwnName}>
        <IconEdit aria-hidden /> Eigener Name
      </DropdownMenuItem>
    </>
  );
}

/**
 * The dialog behind "Eigener Name" of `MealNameItems`: `ask` opens it, `dialog` is rendered beside the menu
 * (the menu closes when it opens). `onName` names the meal and keeps the name for the pickers
 * (`listMealName`); a full list of own names is said in a toast, the meal has its name all the same.
 */
export function useOwnMealName(onName: (name: string) => Promise<{ listed: boolean }>): {
  ask: () => void;
  dialog: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const dialog = (
    <NameDialog
      open={open}
      onOpenChange={setOpen}
      title="Eigener Name"
      confirmLabel="Speichern"
      defaultName=""
      maxLength={40}
      onConfirm={async (name) => {
        const { listed } = await onName(name);
        if (!listed) notify('Die Auswahl ist voll. Der Name gilt nur für diese Mahlzeit');
      }}
    />
  );
  return { ask: () => setOpen(true), dialog };
}
