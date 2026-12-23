import type { ShoppingGroup } from '@ft/shared';
import { useRef } from 'react';
import type { HeadMenuDialogState } from '@/components/HeadMenu';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/**
 * Where the chosen entries go; one tap is enough. "Neue Gruppe" hands the focus to the page's field, so the dialog must
 * not give it back to its button.
 */
export function GroupDialog({
  open,
  onOpenChange,
  groups,
  canLeave,
  onPick,
  onNew,
}: HeadMenuDialogState & {
  groups: readonly ShoppingGroup[];
  /** One of the chosen entries is in a group: "Ohne Gruppe" does something. */
  canLeave: boolean;
  onPick: (group: ShoppingGroup | null) => void;
  onNew: () => void;
}) {
  const toField = useRef(false);
  const pick = (group: ShoppingGroup | null) => {
    onOpenChange(false);
    onPick(group);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton
        onCloseAutoFocus={(e) => {
          if (toField.current) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Gruppieren</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ItemList label="Gruppen" className="-mx-4">
            <ItemRow
              title="Neue Gruppe"
              onOpen={() => {
                toField.current = true;
                onNew();
              }}
            />
            {groups.map((g) => (
              <ItemRow key={g.id} title={g.name} onOpen={() => pick(g)} />
            ))}
            {canLeave && <ItemRow title="Ohne Gruppe" onOpen={() => pick(null)} />}
          </ItemList>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
