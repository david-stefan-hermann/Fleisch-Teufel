import { Link, type LinkProps } from '@tanstack/react-router';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { NameDialog } from '@/components/NameDialog';
import {
  IconAdd,
  IconAi,
  IconArrange,
  IconCopy,
  IconDelete,
  IconEdit,
  IconHistory,
  IconMore,
  IconPaste,
  IconPinned,
  IconReanalyze,
  IconRestore,
  IconSaved,
  IconSaveForReuse,
  IconUnpin,
  type IconType,
} from '@/components/icons';
import type { SwipePin } from '@/components/SwipeRow';
import { Spinner } from '@/components/Spinner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useSubmitting } from '@/hooks/useSubmitting';
import { cn } from '@/lib/utils';

/**
 * The kinds of a head menu in their one order (plan 2026-12-koepfe-ein-menue, H1): whatever order a caller
 * passes, the menu shows them like this, the destructive ones last after a separator. `restore` brings back
 * the removed parts of a page (plan 2026-12-angleichung, C), next to the other kinds that bring something in. `ai`
 * lets Claude work on the content, `arrange` groups or moves what is chosen.
 */
export const HEAD_MENU_ORDER = [
  'add',
  'yesterday',
  'paste',
  'restore',
  'refresh',
  'edit',
  'copy',
  'save',
  'pin',
  'ai',
  'arrange',
  'view',
  'destructive',
] as const;
export type HeadMenuKind = (typeof HEAD_MENU_ORDER)[number];

/** The icon of each kind; `view` names its own (share, show, select), `pin` follows its state. */
const KIND_ICON: Record<Exclude<HeadMenuKind, 'pin' | 'view'>, IconType> = {
  add: IconAdd,
  yesterday: IconHistory,
  paste: IconPaste,
  restore: IconRestore,
  refresh: IconReanalyze,
  edit: IconEdit,
  copy: IconCopy,
  save: IconSaveForReuse,
  ai: IconAi,
  arrange: IconArrange,
  destructive: IconDelete,
};

/** The state a dialog of an item gets from the menu (`NameDialog`, `ReanalyzeDialog`, `ConfirmDialog`). */
export interface HeadMenuDialogState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ActionItem {
  kind: Exclude<HeadMenuKind, 'pin'>;
  /** The item's words: "Kopieren", „„Quark“ einfügen“, "Mahlzeit löschen". */
  label: string;
  /** Another icon than the kind's: `IconSaved` for „„…“ aktualisieren“, `IconClipboardClear`; `view` needs one. */
  icon?: IconType;
  /** Waits for something (save without an ingredient); a kind the place lacks is left out instead. */
  disabled?: boolean;
  /** One word under the label that says why the item waits ("Offline"), else nothing. */
  note?: string;
  /** Acts at once; the caller writes and toasts (copy `notifyCopied`, delete `notify.undo`). With `link`: runs
   *  as the link's click, before it navigates (the camera warm up of "Essen eintragen"). */
  onSelect?: () => unknown;
  /**
   * `onSelect` hands the focus to a field of the page (naming a group): the menu closes first and never takes the focus
   * back, and all of it happens inside the tap, or iOS leaves the keyboard closed.
   */
  toField?: boolean;
  /** Or a page the item opens: a real link (preloaded on intent, like the "+" it replaces in the diary). */
  link?: LinkProps;
  /** Or a dialog the menu opens and controls (save, "Neu analysieren", a `ConfirmDialog` for what has no way back). */
  dialog?: (state: HeadMenuDialogState) => ReactNode;
}

interface PinItem {
  kind: 'pin';
  /** From `usePinAction`: the toast is the swipe's. */
  pin: SwipePin;
  disabled?: boolean;
}

/**
 * The save rule of a page (plan 2026-12-angleichung, B) as one item: the menu turns it into two items, one
 * or none (`saveItems`).
 */
interface SaveRuleItem {
  kind: 'save';
  save: SaveRule;
}

export type HeadMenuItem = ActionItem | PinItem | SaveRuleItem;
/** An item the menu draws: a save rule is turned into its items first. */
type DrawnItem = ActionItem | PinItem;

/** A labelled group of a menu, after its plain items (the clipboard of the diary head: "Kopiert", its name, its actions). */
export interface HeadMenuGroup {
  overline: string;
  title: string;
  subtitle?: string;
  items: (HeadMenuItem | false | null | undefined)[];
}

/** The items in the kind order (stable inside a kind), without the left out ones, save rules turned into items. */
export function orderHeadItems(items: readonly (HeadMenuItem | false | null | undefined)[]): DrawnItem[] {
  return items
    .filter((i): i is HeadMenuItem => !!i)
    .flatMap((i): DrawnItem[] => ('save' in i ? saveItems(i.save) : [i]))
    .map((item, at) => ({ item, at }))
    .sort(
      (a, b) => HEAD_MENU_ORDER.indexOf(a.item.kind) - HEAD_MENU_ORDER.indexOf(b.item.kind) || a.at - b.at,
    )
    .map(({ item }) => item);
}

/**
 * The one ⋯ menu of a head (page, card; plan 2026-12-koepfe-ein-menue, H1): two or more actions of a head go
 * here, a single action stays an icon (paste is always an item, so a head whose only action is paste shows
 * this menu with that one item). Status signs and values stay visible beside it (`data-head-indicator`).
 *
 * One order of kinds (`HEAD_MENU_ORDER`), one icon per kind, the destructive items red and last after a
 * separator. A kind the place lacks is left out by the caller (`false`), never a disabled row; an item that
 * waits for something is `disabled`. Pinning is an item ("Anpinnen" / "Lösen" from `usePinAction`). Nothing
 * asks first: the caller's function writes and toasts; an item may open a dialog the menu controls; only
 * what has no way back asks (a `ConfirmDialog` as the item's dialog); an item with `link` opens a page (the
 * add item of the diary heads: "Essen eintragen", "Training eintragen"). One `useSubmitting` guards the
 * actions: while one runs every item is disabled (menu rows have no busy look). No items: nothing renders.
 */
export function HeadMenu({
  label,
  items,
  group,
  size = 'card',
  onPhoto = false,
  working = false,
}: {
  /** The trigger's name: „Aktionen für <Ding>“. */
  label: string;
  items: (HeadMenuItem | false | null | undefined)[];
  /** A labelled group above the items (the clipboard). */
  group?: HeadMenuGroup | null;
  /** 20 px glyph in a card head, 24 px in a page head. */
  size?: 'card' | 'page';
  /** In the head of a dark photo view (`FullscreenOverlay tone="photo"`). */
  onPhoto?: boolean;
  /**
   * An item started something long that the page goes on without (sorting with the AI): the ⋯ is the spinner until it
   * is done. The menu still opens; the item itself says that it runs (`disabled`, `note`).
   */
  working?: boolean;
}) {
  const { busy, run } = useSubmitting();
  const [openDialog, setOpenDialog] = useState<string | null>(null);
  // Controlled, so a link item closes it at once (the link's own click keeps Radix from doing so).
  const [open, setOpen] = useState(false);
  const toField = useRef(false);
  const main = orderHeadItems(items);
  const grouped = group ? orderHeadItems(group.items) : [];
  // A key per item by its kind and place among its kind, never by its words: a save item that turns from
  // "„…“ aktualisieren" into "Als Meal speichern" while its dialog is open keeps that dialog open.
  const keys = new Map<DrawnItem, string>();
  const seen = new Map<HeadMenuKind, number>();
  for (const item of [...grouped, ...main]) {
    const n = seen.get(item.kind) ?? 0;
    seen.set(item.kind, n + 1);
    keys.set(item, `${item.kind}:${n}`);
  }
  // An item that went away (the save item once the thing equals its saved one) takes its dialog with it,
  // so the dialog never opens by itself when the item comes back.
  if (openDialog !== null && ![...keys.values()].includes(openDialog)) setOpenDialog(null);
  if (main.length === 0 && grouped.length === 0) return null;
  const itemKey = (item: DrawnItem) => keys.get(item)!;
  const plain = main.filter((i) => i.kind !== 'destructive');
  const destructive = main.filter((i) => i.kind === 'destructive');

  const row = (item: DrawnItem) => {
    const key = itemKey(item);
    if (item.kind === 'pin') {
      const Icon = item.pin.pinned ? IconUnpin : IconPinned;
      return (
        <DropdownMenuItem
          key={key}
          disabled={item.disabled || busy}
          onSelect={() => void run(async () => void (await item.pin.onToggle()))}
        >
          <Icon aria-hidden /> {item.pin.pinned ? 'Lösen' : 'Anpinnen'}
        </DropdownMenuItem>
      );
    }
    const Icon = item.icon ?? (item.kind === 'view' ? null : KIND_ICON[item.kind]);
    const act = item.onSelect;
    if (item.link)
      return (
        <DropdownMenuItem key={key} asChild disabled={item.disabled || busy}>
          <Link
            {...item.link}
            preload="intent"
            onClick={() => {
              act?.();
              setOpen(false);
            }}
          >
            {Icon && <Icon aria-hidden />} {item.label}
          </Link>
        </DropdownMenuItem>
      );
    return (
      <DropdownMenuItem
        key={key}
        variant={item.kind === 'destructive' ? 'destructive' : 'default'}
        disabled={item.disabled || busy}
        onSelect={() => {
          if (item.dialog) setOpenDialog(key);
          else if (item.toField) {
            toField.current = true;
            // Closed at once: an open menu keeps the focus inside itself.
            flushSync(() => setOpen(false));
            act?.();
          } else if (act) void run(async () => void (await act()));
        }}
      >
        {Icon && <Icon aria-hidden />}{' '}
        {item.note ? (
          <span className="min-w-0">
            <span className="block">{item.label}</span>
            <span className="block text-xs text-muted-foreground">{item.note}</span>
          </span>
        ) : (
          item.label
        )}
      </DropdownMenuItem>
    );
  };

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant={onPhoto ? 'on-photo' : 'ghost'}
            size="icon"
            aria-label={label}
            aria-busy={working || undefined}
            // On the dark ground itself no scrim is needed.
            className={onPhoto ? 'bg-transparent' : undefined}
          >
            {working ? (
              <Spinner size={size === 'card' ? 5 : 6} />
            ) : (
              <IconMore
                className={cn(size === 'card' && 'size-5', !onPhoto && 'text-muted-foreground')}
                aria-hidden
              />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(e) => {
            if (toField.current) e.preventDefault();
            toField.current = false;
          }}
        >
          {plain.map(row)}
          {/* The group after the plain items (plan 2026-12-angleichung, E), so a red item of it stays last. */}
          {group && grouped.length > 0 && (
            <>
              {plain.length > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel overline={group.overline} subtitle={group.subtitle}>
                {group.title}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {grouped.map(row)}
            </>
          )}
          {(plain.length > 0 || grouped.length > 0) && destructive.length > 0 && <DropdownMenuSeparator />}
          {destructive.map(row)}
        </DropdownMenuContent>
      </DropdownMenu>
      {[...grouped, ...main].map((item) =>
        item.kind !== 'pin' && item.dialog ? (
          <Fragment key={itemKey(item)}>
            {item.dialog({
              open: openDialog === itemKey(item),
              onOpenChange: (open) => setOpenDialog(open ? itemKey(item) : null),
            })}
          </Fragment>
        ) : null,
      )}
    </>
  );
}

/**
 * The save items of a page (plan 2026-12-angleichung, B; an item `{ kind: 'save', save }` of `HeadMenu`), one rule for every place of the save family (the
 * diary group page, the package page, the sport page, the AI review, the diary card menus, the clipboard):
 * attached to a live saved meal or training (`saved`) and different from it, two items, „„<Name>“
 * aktualisieren“ (`IconSaved`, acts at once through `onUpdate`, which toasts) and "Als neues … speichern";
 * not attached, one item "Als … speichern"; attached and `equal`, none. Saving as new asks only the name
 * (`NameDialog` "Meal speichern" / "Training speichern", prefilled with `defaultName`) and calls `onSaveNew`.
 */
export interface SaveRule {
  thing: 'Meal' | 'Training';
  /** The live saved meal or training the page's thing is attached to, else null. */
  saved?: { name: string } | null;
  /** The thing equals its saved one: nothing to save. */
  equal?: boolean;
  defaultName: string;
  maxLength?: number;
  /** Waits for something (no part left, a running action). */
  disabled?: boolean;
  onUpdate?: () => unknown;
  onSaveNew: (name: string) => Promise<void> | void;
}

export function saveItems({
  thing,
  saved,
  equal = false,
  defaultName,
  maxLength,
  disabled,
  onUpdate,
  onSaveNew,
}: SaveRule): DrawnItem[] {
  if (saved && equal) return [];
  const saveNew: DrawnItem = {
    kind: 'save',
    label: saved ? `Als neues ${thing} speichern` : `Als ${thing} speichern`,
    disabled,
    dialog: (state) => (
      <NameDialog
        {...state}
        title={`${thing} speichern`}
        confirmLabel={`${thing} speichern`}
        defaultName={defaultName}
        maxLength={maxLength}
        onConfirm={onSaveNew}
      />
    ),
  };
  if (!saved || !onUpdate) return [saveNew];
  return [
    { kind: 'save', label: `„${saved.name}“ aktualisieren`, icon: IconSaved, disabled, onSelect: onUpdate },
    saveNew,
  ];
}
