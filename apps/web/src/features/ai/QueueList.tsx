import { IconDelete } from '@/components/icons';
import { Spinner } from '@/components/Spinner';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { SectionToggle, TextLink } from '@/components/tappable';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { useDb } from '@/app/session';
import { MealPhoto, PhotoCount } from '@/components/MealPhoto';
import { Section } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import type { AiQueueItem } from '@/db/dexie';
import { fmtTime } from '@/lib/format';
import { restoreQueueItem, retryQueueItem, takeQueueItem } from './queue';
import { useAiImages } from './useAiImage';

/** Remembers whether "Offene Analysen" on the food page is open (per device, default closed). */
const QUEUE_OPEN_KEY = 'ft:photo:queueOpen';
function readQueueOpen(): boolean {
  try {
    return localStorage.getItem(QUEUE_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}
function writeQueueOpen(open: boolean) {
  try {
    localStorage.setItem(QUEUE_OPEN_KEY, open ? '1' : '0');
  } catch {
    /* private mode: just not remembered */
  }
}

/** "Offene Analysen (N)" on the food page: collapsible, closed by default, remembered per device. */
export function QueueList({ queue, onOpen }: { queue: AiQueueItem[]; onOpen: (localId: number) => void }) {
  const [open, setOpen] = useState(readQueueOpen);
  return (
    <Section>
      <Collapsible
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          writeQueueOpen(next);
        }}
      >
        <SectionToggle>Offene Analysen ({queue.length})</SectionToggle>
        <CollapsibleContent>
          <ItemList label="Offene Analysen" className="border-t border-border/70">
            {queue.map((q) => (
              <QueueRow key={q.localId} item={q} onOpen={() => onOpen(q.localId!)} />
            ))}
          </ItemList>
        </CollapsibleContent>
      </Collapsible>
    </Section>
  );
}

/**
 * One open analysis on the food page: waiting, running, failed, or finished and waiting for its
 * review (a tap opens it). The hint is the title and the state a badge, like `PendingAnalysisRow` in
 * the diary. The trash (or a swipe to the left) discards it with undo; a failed one has
 * "Wiederholen".
 */
function QueueRow({ item, onOpen }: { item: AiQueueItem; onOpen: () => void }) {
  const db = useDb();
  const photos = useAiImages(item);
  const first = photos?.[0];
  const failed = item.status === 'failed' && !item.result;
  const name = item.text.trim() || (item.textOnly ? 'Beschreibung' : 'Foto-Analyse');
  const state =
    item.status === 'pending' ? (
      <Badge variant="muted">Wartet auf Verbindung</Badge>
    ) : item.status === 'analyzing' ? (
      <Badge variant="muted">Wird analysiert…</Badge>
    ) : item.result ? (
      <Badge variant="secondary">{item.result.items.length} Lebensmittel erkannt</Badge>
    ) : (
      <Badge variant="warn">Fehlgeschlagen</Badge>
    );

  /** A paid result and its photos: gone only once the undo toast has passed. */
  async function discard() {
    const taken = await takeQueueItem(db, item.localId!);
    if (!taken) return;
    notify.undo(
      item.text.trim() ? `„${name}“ gelöscht` : `${name} gelöscht`,
      () => void restoreQueueItem(db, taken),
    );
  }

  return (
    <ItemRow
      className="select-none"
      leading={
        <span className="relative block size-12">
          <MealPhoto
            blob={first?.blob ?? null}
            blobKey={`aiPhoto:${item.localId}:${first?.id}`}
            alt=""
            className="size-12 rounded-md"
          />
          <PhotoCount count={photos?.length ?? 0} />
          {item.status === 'analyzing' && (
            <span className="absolute inset-0 grid place-items-center rounded-md bg-scrim/45 text-on-photo">
              <Spinner size={5} />
            </span>
          )}
        </span>
      }
      title={name}
      badges={state}
      subtitle={fmtTime(item.createdAt)}
      lines={failed && item.error ? [{ text: item.error, tone: 'error' }] : undefined}
      below={
        failed && <TextLink onClick={() => void retryQueueItem(db, item.localId!)}>Wiederholen</TextLink>
      }
      onOpen={item.result ? onOpen : undefined}
      trailing={
        <Button variant="ghost" size="icon-lg" aria-label={`${name} löschen`} onClick={() => void discard()}>
          <IconDelete className="size-5 text-destructive" aria-hidden />
        </Button>
      }
      deleteLabel={`${name} löschen`}
      onDelete={() => void discard()}
    />
  );
}
