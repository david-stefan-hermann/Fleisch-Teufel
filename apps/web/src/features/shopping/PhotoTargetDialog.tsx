import type { ShoppingListView } from '@ft/shared';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** The entry the chosen photos go to: those in their place, as when they are dragged; one tap is enough. */
export function PhotoTargetDialog({
  open,
  onOpenChange,
  view,
  source,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  view: ShoppingListView;
  /** The entry that holds all of the chosen photos already. */
  source: string | null;
  onPick: (entry: { id: string; text: string }) => void;
}) {
  const targets = [
    ...view.ungrouped.map((e) => ({ item: e.item, group: undefined })),
    ...view.groups.flatMap((g) => g.entries.map((e) => ({ item: e.item, group: g.group.name }))),
  ].filter((t) => t.item.id !== source);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton>
        <DialogHeader>
          <DialogTitle>Verschieben</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ItemList label="Einträge" className="-mx-4">
            {targets.map(({ item, group }) => (
              <ItemRow
                key={item.id}
                title={item.text}
                subtitle={group}
                onOpen={() => {
                  onOpenChange(false);
                  onPick(item);
                }}
              />
            ))}
          </ItemList>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
