import { Callout } from '@/components/Callout';
import { SwitchRow } from '@/components/tappable';
import { IconReminder } from '@/components/icons';
import { useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { Page, Section, SectionBody } from '@/components/Page';
import { TimeField } from '@/components/DateField';
import { useSubmitting } from '@/hooks/useSubmitting';
import { errorMessage } from '@/lib/api';
import {
  DEFAULT_REMIND_AT,
  disableReminder,
  enableReminder,
  readReminder,
  reminderApi,
  reminderBlocker,
  ReminderError,
  type ReminderSettings,
} from '@/lib/reminder';

/**
 * Mehr → Erinnerung: one optional notification a day at a chosen time, only when nothing was logged
 * yet that day, per device. Forgetting is the most common reason diaries stay empty; this is the
 * whole feature, nothing else nudges.
 */
export function ReminderPage() {
  const blocker = reminderBlocker();
  const [server, setServer] = useState<boolean | 'offline' | null>(null);
  // Unsupported browsers have nothing to read; everywhere else the state comes from the browser and server.
  const [current, setCurrent] = useState<ReminderSettings | null | undefined>(() =>
    blocker === 'unsupported' ? null : undefined,
  );
  const [time, setTime] = useState(DEFAULT_REMIND_AT);
  // What the switch shows: the person's last choice while it is being applied, else the stored state.
  const [wantOn, setWantOn] = useState<boolean | null>(null);
  const { run } = useSubmitting();
  // `want` is what the person asked for last, `stored` what browser and server hold. `settle` walks
  // from one to the other one step at a time, so a switch tap during a time save is never lost and an
  // older step never undoes a newer choice.
  const want = useRef<{ on: boolean; at: string }>({ on: false, at: DEFAULT_REMIND_AT });
  const stored = useRef<ReminderSettings | null>(null);
  const shownTime = useRef(DEFAULT_REMIND_AT);
  // Whether the time field has focus (its picker may be open); refs are detached before unmount cleanups.
  const timeFocused = useRef(false);

  useEffect(() => {
    let alive = true;
    reminderApi.config().then(
      (c) => alive && setServer(c.enabled),
      () => alive && setServer('offline'),
    );
    if (blocker !== 'unsupported')
      readReminder().then(
        (r) => {
          if (!alive) return;
          stored.current = r;
          want.current = { on: !!r, at: r?.remindAt ?? shownTime.current };
          setCurrent(r);
          if (r) showTime(r.remindAt);
        },
        () => alive && setCurrent(null),
      );
    return () => {
      alive = false;
    };
  }, [blocker]);

  // Leaving the page while the time field still has focus saves the time it shows.
  const leave = useRef(() => {});
  useEffect(() => {
    leave.current = () => {
      if (timeFocused.current) saveTime();
    };
  });
  useEffect(() => () => leave.current(), []);

  const on = !!current;
  const canUse = blocker === null && server === true;
  const notice = reminderNotice(blocker, server);

  function showTime(at: string) {
    shownTime.current = at;
    setTime(at);
  }

  /** Subscribes and stores the time; null after a failure (already toasted). */
  async function turnOn(at: string, moved: boolean): Promise<ReminderSettings | null> {
    try {
      const next = await enableReminder(at);
      notify.success(moved ? `Erinnerung um ${at}` : `Erinnerung täglich um ${at} Uhr`);
      return next;
    } catch (e) {
      if (e instanceof ReminderError) {
        if (e.reason === 'permission')
          notify.error(
            'Mitteilungen wurden nicht erlaubt. Erlaube sie in den Einstellungen des Geräts für diese App',
          );
        else if (e.reason === 'server_disabled') notify.error('Der Server kann keine Mitteilungen senden');
        else notify.error('Der Service Worker läuft noch nicht. Lade die App einmal neu');
      } else notify.error(errorMessage(e));
      return null;
    }
  }

  function keep(next: ReminderSettings | null) {
    stored.current = next;
    setCurrent(next);
  }

  /**
   * A step failed: the page shows again what is stored (switch and time), nothing is retried. Only the
   * failed step is taken back: when switching on (or a new time) fails while the person has switched
   * off in the meantime, the off still stands; true then, because that step is still to be taken.
   */
  function rollBack(failed: 'on' | 'off'): boolean {
    const s = stored.current;
    const stayOn = failed === 'on' ? want.current.on && !!s : !!s;
    want.current = { on: stayOn, at: s?.remindAt ?? want.current.at };
    if (s) showTime(s.remindAt);
    return !stayOn && !!s;
  }

  function settle() {
    return run(async () => {
      try {
        for (;;) {
          const w = want.current;
          const s = stored.current;
          if (w.on && s?.remindAt !== w.at) {
            const next = await turnOn(w.at, !!s);
            if (!next) {
              if (rollBack('on')) continue;
              return;
            }
            keep(next);
          } else if (!w.on && s) {
            try {
              await disableReminder();
            } catch (e) {
              notify.error(errorMessage(e));
              rollBack('off');
              return;
            }
            keep(null);
            notify('Erinnerung aus');
          } else return;
        }
      } finally {
        setWantOn(null);
      }
    });
  }

  function toggle(v: boolean) {
    want.current = { on: v, at: shownTime.current };
    setWantOn(v);
    void settle();
  }

  /** While the reminder is on, the shown time is its time (plan V3): saved once the picker is closed. */
  function saveTime() {
    const at = shownTime.current;
    if (!want.current.on || want.current.at === at) return;
    want.current = { on: true, at };
    void settle();
  }

  /**
   * iOS reports every turn of its wheel as a change, so a change waits for the field to lose focus
   * (picker closed, tap elsewhere). A change while the field has no focus (Android's dialog) saves at once.
   */
  function changeTime(at: string) {
    showTime(at);
    if (!timeFocused.current) saveTime();
  }

  return (
    <Page title="Erinnerung" back="/more" withTabBar={false}>
      <Section>
        <SwitchRow
          label="Täglich erinnern"
          icon={<IconReminder className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
          checked={wantOn ?? on}
          disabled={!canUse || current === undefined}
          onCheckedChange={toggle}
        />
        <SectionBody className="pt-0">
          <TimeField
            label="Uhrzeit"
            value={time}
            step={300}
            disabled={!canUse}
            onFocus={() => {
              timeFocused.current = true;
            }}
            onBlur={() => {
              timeFocused.current = false;
              saveTime();
            }}
            onChange={(v) => v && changeTime(v)}
            className="w-40"
          />
          {notice && <Callout tone={notice.tone}>{notice.text}</Callout>}
        </SectionBody>
      </Section>
    </Page>
  );
}

/**
 * Why the reminder cannot be set up here (browser, device, server), or null when it can. The iPhone
 * steps are a way to get there, not a fault, so they stand in a neutral callout.
 */
function reminderNotice(
  blocker: ReturnType<typeof reminderBlocker>,
  server: boolean | 'offline' | null,
): { text: string; tone: 'neutral' | 'warn' } | null {
  if (blocker === 'ios_not_installed')
    return {
      tone: 'neutral',
      text: 'Auf dem iPhone gibt es Mitteilungen nur für die installierte App: Teilen → „Zum Home-Bildschirm“, dann hier einschalten.',
    };
  const text =
    blocker === 'unsupported'
      ? 'Dieser Browser unterstützt keine Mitteilungen für Web-Apps'
      : blocker === 'denied'
        ? 'Mitteilungen sind für diese App blockiert. Erlaube sie in den Einstellungen des Geräts'
        : server === false
          ? 'Der Server ist nicht für Mitteilungen eingerichtet'
          : server === 'offline'
            ? 'Nur online einzurichten'
            : null;
  return text ? { tone: 'warn', text } : null;
}
