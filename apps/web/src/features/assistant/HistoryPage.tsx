/**
 * Mehr → Assistent: everything said or typed to the assistant and what became of it, newest first,
 * grouped by day (frame D1 of the mockup). This device's turns come first and work offline, with
 * "Rückgängig", "Verwerfen" (with undo) for waiting ones and "Wiederholen" for failed ones; online the turns of
 * other devices are added from the server (read only). A recording plays while it is there (on the
 * device while it waits, on the server for `ASSISTANT_AUDIO_DAYS`).
 */
import { Badge } from '@/components/ui/badge';
import { type AssistantOp, type AssistantTurnRow } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconMic, IconPause, IconPlay } from '@/components/icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '@/app/session';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { EmptyState, Page, Section } from '@/components/Page';
import { useObjectUrl } from '@/components/MealPhoto';
import { Button } from '@/components/ui/button';
import { TextLink } from '@/components/tappable';
import type { AssistantTurn } from '@/db/dexie';
import { useSettings } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { api, errorMessage, MessageError } from '@/lib/api';
import { today as todayOf } from '@/lib/day';
import { fmtRelativeDay, fmtTime, fmtWeight } from '@/lib/format';
import { notify } from '@/lib/notify';
import { discardTurn, reportDiscarded, restoreTurn, retryTurn, undoTurn } from './queue';

/** One line of the history, from this device or from the server. */
interface Line {
  key: string;
  at: number;
  typed: boolean;
  said: string;
  did: string[];
  badges: { label: string; tone?: 'wait' }[];
  local?: AssistantTurn;
  /** Recording on the server. */
  serverAudio?: string;
}

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** What a turn of another device did, from its operations (read only, no undo). */
export function describeOps(ops: readonly AssistantOp[], mealNames: readonly string[]): string[] {
  // The name the server resolved; turns of older versions only know the index.
  const nameOf = (m: number | null, named?: string | null) =>
    named ?? (m === null ? null : (mealNames[m] ?? ''));
  const meal = (m: number | null, named?: string | null) => {
    const name = nameOf(m, named);
    return name === null ? '' : `${name}: `;
  };
  return ops.flatMap((op) => {
    switch (op.kind) {
      case 'logFood':
        return [
          `${meal(op.meal, op.mealName)}${op.items.map((i) => `${i.food.name}, ${fmtWeight(i.grams)}`).join(' · ')}`,
        ];
      case 'logEstimate':
        return [`${meal(op.meal, op.mealName)}${op.name} (geschätzt)`];
      case 'logQuick':
        return [`${meal(op.meal, op.mealName)}${op.text || 'Schnelleingabe'}`];
      case 'setWeight':
        return [`Gewicht: ${String(op.kg).replace('.', ',')} kg`];
      case 'logTraining':
        return ['Training eingetragen'];
      case 'deleteEntries':
        return ['Einträge gelöscht'];
      case 'moveEntries':
        return [`Verschoben nach ${nameOf(op.toMeal, op.toMealName) ?? ''}`];
      case 'replaceEntry':
        return [`Ersetzt durch ${op.item.food.name}, ${fmtWeight(op.item.grams)}`];
      case 'deleteTrainings':
        return ['Training gelöscht'];
      case 'updateEntry':
        return [`Menge geändert: ${fmtWeight(op.grams)}`];
      case 'copyEntries':
        return [`${meal(op.toMeal, op.mealName)}kopiert`];
      case 'logSavedMeal':
        return [`${meal(op.meal, op.mealName)}Meal eingetragen`];
      case 'saveMeal':
        return [`Meal gespeichert: ${op.name}`];
      case 'addShopping':
        return [`${op.listName ? `Liste „${op.listName}“` : 'Einkaufsliste'}: ${op.entries.join(', ')}`];
      case 'tickShopping':
        return ['Einträge abgehakt'];
      case 'openCamera':
        return ['Kamera geöffnet'];
    }
  });
}

function localLine(t: AssistantTurn, serverAudio: boolean): Line {
  const waiting = t.status === 'waiting' || t.status === 'sending';
  const said = t.transcript ?? t.text ?? (t.durationMs ? `Aufnahme · ${clock(t.durationMs)}` : 'Aufnahme');
  const did: string[] = [];
  for (const a of t.applied ?? []) did.push(a.detail ?? a.text);
  if (t.question) did.unshift(`Frage: ${t.question.text}`);
  if (!t.applied?.length && !t.question && t.reply) did.push(t.reply);
  if (t.status === 'failed' && t.error) did.push(t.error);
  const badges: Line['badges'] = [];
  if (waiting) badges.push({ label: 'wartet', tone: 'wait' });
  if (t.status === 'discarded') badges.push({ label: 'verworfen' });
  if (t.undoneAt) badges.push({ label: 'rückgängig gemacht' });
  if (t.applied?.some((a) => a.guessed)) badges.push({ label: 'geschätzt' });
  if (t.status === 'failed') badges.push({ label: 'fehlgeschlagen', tone: 'wait' });
  return {
    key: t.requestId,
    at: t.createdAt,
    typed: t.source === 'text',
    said: t.transcript || t.text ? `„${said}“` : said,
    did,
    badges,
    local: t,
    ...(serverAudio && { serverAudio: t.requestId }),
  };
}

function serverLine(r: AssistantTurnRow, mealNames: readonly string[]): Line {
  const did = describeOps(r.ops, mealNames);
  if (r.question) did.unshift(`Frage: ${r.question.text}`);
  if (!r.ops.length && !r.question && r.reply) did.push(r.reply);
  const badges: Line['badges'] = [];
  if (r.outcome === 'undone') badges.push({ label: 'rückgängig gemacht' });
  if (r.ops.some((o) => (o.kind === 'logFood' && o.items.some((i) => i.guessed)) || o.kind === 'logEstimate'))
    badges.push({ label: 'geschätzt' });
  if (r.status === 'failed') badges.push({ label: 'fehlgeschlagen', tone: 'wait' });
  return {
    key: r.id,
    at: Date.parse(r.createdAt),
    typed: r.source === 'text',
    said: r.transcript ? `„${r.transcript}“` : 'Aufnahme',
    did,
    badges,
    ...(r.hasAudio && { serverAudio: r.id }),
  };
}

export function AssistantHistoryPage() {
  const { db } = useSession();
  const settings = useSettings();
  const mealNames = settings?.mealNames ?? [];
  const local = useLiveQuery(() => db.assistantTurns.orderBy('createdAt').reverse().toArray(), [db]);
  const [server, setServer] = useState<{ turns: AssistantTurnRow[]; more: boolean } | null>(null);
  const [before, setBefore] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const q = before ? `?before=${encodeURIComponent(before)}` : '';
    api<{ turns: AssistantTurnRow[]; more: boolean }>(`/api/assistant/turns${q}`, { timeoutMs: 10_000 }).then(
      (r) => {
        if (live)
          setServer((prev) => ({
            turns: [...(before ? (prev?.turns ?? []) : []), ...r.turns],
            more: r.more,
          }));
      },
      () => {
        // Offline: this device's history only.
      },
    );
    return () => {
      live = false;
    };
  }, [before]);

  if (!local)
    return (
      <Page title="Assistent" back="/more" withTabBar={false}>
        {null}
      </Page>
    );
  const audioOnServer = new Set((server?.turns ?? []).filter((t) => t.hasAudio).map((t) => t.id));
  const mine = new Set(local.map((t) => t.requestId));
  const lines = [
    ...local.map((t) => localLine(t, audioOnServer.has(t.requestId))),
    ...(server?.turns ?? []).filter((t) => !mine.has(t.id)).map((t) => serverLine(t, mealNames)),
  ].sort((a, b) => b.at - a.at);
  const today = todayOf();
  const days = new Map<string, Line[]>();
  for (const l of lines) {
    const d = todayOf(new Date(l.at));
    days.set(d, [...(days.get(d) ?? []), l]);
  }

  const dayList = [...days];
  const more = server?.more
    ? { label: 'Ältere laden', onClick: () => setBefore(server.turns.at(-1)!.createdAt) }
    : undefined;
  return (
    <Page title="Assistent" back="/more" withTabBar={false}>
      {lines.length === 0 && <EmptyState icon={<IconMic />} title="Noch nichts gesagt" />}
      {dayList.map(([day, rows], i) => (
        <Section key={day} title={fmtRelativeDay(day, today)}>
          <ItemList more={i === dayList.length - 1 ? more : undefined}>
            {rows.map((l) => (
              <HistoryRow key={l.key} line={l} />
            ))}
          </ItemList>
        </Section>
      ))}
    </Page>
  );
}

function HistoryRow({ line }: { line: Line }) {
  const { db } = useSession();
  const { busy, run } = useSubmitting();
  const t = line.local;
  const waiting = t && (t.status === 'waiting' || t.status === 'failed');
  const action =
    t && t.undo?.length && !t.undoneAt
      ? { label: 'Rückgängig', run: () => void undoTurn(db, t.localId!) }
      : t?.status === 'failed'
        ? { label: 'Wiederholen', run: () => void retryTurn(db, t.localId!) }
        : null;
  async function discard(localId: number) {
    const was = await discardTurn(db, localId);
    if (!was) return;
    // The server hears of it when the toast leaves without "Rückgängig".
    const report = () => void reportDiscarded(db, was);
    notify.undo(
      was.source === 'text' ? 'Text verworfen' : 'Aufnahme verworfen',
      () => void restoreTurn(db, was).catch((e: unknown) => notify.error(errorMessage(e))),
      { onAutoClose: report, onDismiss: report },
    );
  }
  return (
    <ItemRow
      title={line.said}
      multiline
      badges={
        <>
          {line.typed && <Badge variant="muted">getippt</Badge>}
          {line.badges.map((b) => (
            <Badge key={b.label} variant={b.tone === 'wait' ? 'warn' : 'muted'}>
              {b.label}
            </Badge>
          ))}
        </>
      }
      subtitle={[fmtTime(line.at), ...line.did].join('\n')}
      trailing={<PlayButton turn={t} serverId={line.serverAudio} />}
      below={
        (action || waiting) && (
          <>
            {action && <TextLink onClick={action.run}>{action.label}</TextLink>}
            {waiting && (
              <TextLink disabled={busy} onClick={() => void run(() => discard(t.localId!))}>
                Verwerfen
              </TextLink>
            )}
          </>
        )
      }
    />
  );
}

/** Longer than this the server counts as out of reach. */
const AUDIO_TIMEOUT_MS = 30_000;
const NOT_PLAYABLE = 'Abspielen nicht möglich';

/** The server's copy of a recording; what fails is said in a word for the person. */
async function fetchAudio(id: string): Promise<Blob> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUDIO_TIMEOUT_MS);
  try {
    const res = await fetch(`/api/assistant/turns/${encodeURIComponent(id)}/audio`, {
      credentials: 'same-origin',
      signal: controller.signal,
    });
    if (res.status === 404) throw new MessageError('Aufnahme nicht mehr vorhanden');
    if (!res.ok) throw new MessageError(NOT_PLAYABLE);
    return await res.blob();
  } catch (e) {
    throw e instanceof MessageError ? e : new MessageError('Keine Verbindung zum Server');
  } finally {
    clearTimeout(timer);
  }
}

/** Plays the recording: the device's copy while it waits, else the server's. */
function PlayButton({ turn, serverId }: { turn?: AssistantTurn; serverId?: string }) {
  const [fetched, setFetched] = useState<Blob | null>(null);
  const [playing, setPlaying] = useState(false);
  const { busy, run } = useSubmitting();
  const audio = useRef<HTMLAudioElement>(null);
  const localAudio = turn?.audio;
  const localType = turn?.audioType;
  const localBlob = useMemo(
    () => (localAudio ? new Blob([localAudio], { type: localType ?? 'audio/webm' }) : null),
    [localAudio, localType],
  );
  const blob = localBlob ?? fetched;
  const url = useObjectUrl(blob, turn?.audio ? `local:${turn.requestId}` : serverId);
  if (!localBlob && !serverId) return null;

  const toggle = () => {
    const el = audio.current;
    if (playing && el && !el.paused) {
      el.pause();
      return;
    }
    if (!blob && serverId) {
      void run(async () => {
        setFetched(await fetchAudio(serverId));
        // Starts once the element has the new source (`autoPlay`).
        setPlaying(true);
      });
      return;
    }
    // In the tap itself (also after a blocked autoplay, which left `playing` set).
    el?.play().catch((e: unknown) => {
      setPlaying(false);
      // Paused before it began is no failure.
      if (!(e instanceof DOMException && e.name === 'AbortError')) notify.error(NOT_PLAYABLE);
    });
  };

  return (
    <>
      <Button
        variant="outline"
        size="icon-lg"
        aria-label={playing ? 'Anhalten' : 'Aufnahme abspielen'}
        className="rounded-full"
        busy={busy}
        onClick={toggle}
      >
        {playing ? <IconPause className="size-4" aria-hidden /> : <IconPlay className="size-4" aria-hidden />}
      </Button>
      {url && (
        <audio
          ref={audio}
          src={url}
          autoPlay={playing}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => {
            // Only when it was to play: a list with a broken recording says nothing by itself.
            if (playing) notify.error(NOT_PLAYABLE);
            setPlaying(false);
          }}
        />
      )}
    </>
  );
}
