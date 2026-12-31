import { MAX_SHOPPING_GROUP_NAME, type ShoppingEntry } from '@ft/shared';
import type { PointerEvent } from 'react';
import { InlineName } from '@/components/desktop/InlineName';
import { PickArea } from '@/components/desktop/PickArea';
import { HeadMenu, type HeadMenuItem } from '@/components/HeadMenu';
import { Section } from '@/components/Page';
import { EntryRows, type RowActions } from './EntryRows';

/** A group of the list, or the entries without one (`groupId` null). Entries are dragged into it and ordered in it. */
export function GroupCard({
  groupId,
  name,
  entries,
  menu,
  renaming,
  draft,
  onRenamed,
  onRename,
  onDrag,
  actions,
}: {
  groupId: string | null;
  name: string;
  entries: readonly ShoppingEntry[];
  menu?: (HeadMenuItem | false)[];
  renaming?: boolean;
  /** What the field of the name begins with instead of the name. */
  draft?: string;
  onRenamed?: () => void;
  onRename?: (name: string) => void;
  /** The pointer on the head: the group is dragged. */
  onDrag?: (e: PointerEvent<HTMLElement>, card: HTMLElement) => void;
  actions: RowActions;
}) {
  return (
    <PickArea
      match="[data-section-head]"
      data-shop-group={groupId ?? ''}
      data-name={name}
      data-entry={groupId ?? undefined}
      className="rounded-lg [&_[data-section-head]]:select-none"
      onPress={(e, _, card) => onDrag?.(e, card)}
    >
      <Section
        title={
          renaming ? (
            <InlineName
              label="Name der Gruppe"
              name={name}
              draft={draft}
              maxLength={MAX_SHOPPING_GROUP_NAME}
              onSave={(next) => onRename?.(next)}
              onClose={() => onRenamed?.()}
            />
          ) : (
            name
          )
        }
        action={menu && <HeadMenu label={`Aktionen für ${name}`} items={menu} />}
        className="mb-0"
      >
        {entries.length > 0 ? (
          <EntryRows entries={entries} label={name} actions={actions} />
        ) : (
          <p className="min-h-11 px-4 py-2 text-sm text-muted-foreground">Noch nichts drin</p>
        )}
      </Section>
    </PickArea>
  );
}
