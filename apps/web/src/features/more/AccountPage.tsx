import { credentialsSchema, type SessionInfo } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconSignOut } from '@/components/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { useDelayed } from '@/hooks/useDelayed';
import { useEffect, useState, type FormEvent } from 'react';
import { notify } from '@/lib/notify';
import { useSessionContext } from '@/app/session';
import { CardActions } from '@/components/CardActions';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { TextField } from '@/components/Field';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { RowArrow } from '@/components/tappable';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState, Page, Section, SectionBody } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { UsernameHint } from '@/components/UsernameHint';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSyncState } from '@/components/SyncIndicator';
import { hasUploads, localOnlyData } from '@/db/localOnly';
import { wipeWarning } from '@/features/more/wipeWarning';
import { endpoints, errorMessage } from '@/lib/api';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtAgo, fmtDate } from '@/lib/format';

export function AccountPage() {
  const { session, signOut } = useSessionContext();
  const navigate = useNavigate();
  const sync = useSyncState();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'logout' | 'wipe'>(null);
  const [leaving, setLeaving] = useState(false);
  // The last upload before wiping failed: the dialog says so and the next tap wipes anyway.
  const [uploadFailed, setUploadFailed] = useState(false);
  const closeConfirm = () => {
    setConfirm(null);
    setUploadFailed(false);
  };
  const engine = session?.sync;
  const local = useLiveQuery(async () => (session ? localOnlyData(session.db) : undefined), [session]);
  // Signed-in devices (online only; the list is informational, loaded once per visit and again after
  // a password change, which signs the other devices out).
  const [devices, setDevices] = useState<SessionInfo[] | null | 'offline'>(null);
  const [devicesLoad, setDevicesLoad] = useState(0);
  useEffect(() => {
    let alive = true;
    endpoints.sessions().then(
      (r) => alive && setDevices(r.sessions),
      () => alive && setDevices('offline'),
    );
    return () => {
      alive = false;
    };
  }, [devicesLoad]);
  // A server request: a skeleton only when it takes longer than 300 ms.
  const slowDevices = useDelayed(devices === null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  /** The other device "Abmelden" asks about (kept while the dialog closes, so its title stays). */
  const [deviceOut, setDeviceOut] = useState<SessionInfo | null>(null);
  const [deviceOutOpen, setDeviceOutOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  /** Closed and emptied, but never while the account is being deleted. */
  const closeDelete = () => {
    if (leaving) return;
    setDeleteOpen(false);
    setDeletePassword('');
  };
  if (!session) return null;

  async function signOutDevice(s: SessionInfo) {
    try {
      await endpoints.deleteSession(s.id);
      setDevices((list) => (Array.isArray(list) ? list.filter((x) => x.id !== s.id) : list));
      notify.success('Gerät abgemeldet');
    } catch (e) {
      notify.error(errorMessage(e));
    }
  }

  async function deleteAccount() {
    setLeaving(true);
    try {
      await endpoints.deleteAccount(deletePassword);
      // The account is gone; the device copy goes with it (the logout call inside fails harmlessly).
      await signOut({ wipeLocal: true });
      notify.success('Konto gelöscht');
      await navigate({ to: '/login' });
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setLeaving(false);
    }
  }

  /** "Abmelden" or "Gerätedaten löschen": false keeps the question open when the last upload failed. */
  async function leave(): Promise<boolean> {
    // Wiping with changes or photos not uploaded: one last upload attempt; the person decides on failure.
    if (confirm === 'wipe' && !uploadFailed && local && hasUploads(local)) {
      const ok = await (engine?.sync() ?? Promise.reject(new Error('no session'))).then(
        () => true,
        () => false,
      );
      if (!ok) {
        setUploadFailed(true);
        return false;
      }
    }
    await signOut({ wipeLocal: confirm === 'wipe' });
    await navigate({ to: '/login' });
    return true;
  }
  const pending = sync.pending;

  return (
    <Page title="Konto" back="/more" withTabBar={false}>
      <Section>
        <KeyValueList>
          <KeyValueRow label="E-Mail" value={session.user.email} />
          <KeyValueRow label="Konto seit" value={fmtDate(session.user.createdAt.slice(0, 10))} />
        </KeyValueList>
        <ItemList label="Zugang" className="border-t border-border/70">
          <ItemRow title="Passwort ändern" onOpen={() => setPasswordOpen(true)} openIcon={<RowArrow />} />
        </ItemList>
      </Section>
      <PasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        email={session.user.email}
        onChanged={() => setDevicesLoad((n) => n + 1)}
      />
      <Section title="Angemeldete Geräte">
        {devices === null ? (
          slowDevices && (
            <SectionBody aria-busy="true">
              <Skeleton className="h-11" />
            </SectionBody>
          )
        ) : devices === 'offline' ? (
          <EmptyState compact title="Nur online verfügbar" className="pt-0" />
        ) : (
          <ItemList label="Angemeldete Geräte">
            {devices.map((d) => (
              <ItemRow
                key={d.id}
                title={describeAgent(d.userAgent)}
                badges={d.current && <Badge variant="muted">dieses Gerät</Badge>}
                subtitle={`Zuletzt aktiv ${fmtAgo(d.lastSeenAt)} · angemeldet seit ${fmtDate(
                  new Date(d.createdAt).toISOString().slice(0, 10),
                )}`}
                trailing={
                  !d.current && (
                    <RowAction
                      onClick={() => {
                        setDeviceOut(d);
                        setDeviceOutOpen(true);
                      }}
                      aria-label={`„${describeAgent(d.userAgent)}“ abmelden`}
                    >
                      Abmelden
                    </RowAction>
                  )
                }
              />
            ))}
          </ItemList>
        )}
      </Section>
      <ConfirmDialog
        open={deviceOutOpen}
        onOpenChange={setDeviceOutOpen}
        title={`„${deviceOut ? describeAgent(deviceOut.userAgent) : ''}“ abmelden?`}
        description="Das Gerät muss sich danach neu anmelden."
        confirmLabel="Abmelden"
        onConfirm={() => (deviceOut ? signOutDevice(deviceOut) : undefined)}
      />
      <Section aria-label="Abmelden und löschen">
        <CardActions className="pt-4">
          <Button variant="outline" onClick={() => setConfirm('logout')}>
            <IconSignOut aria-hidden /> Abmelden
          </Button>
          <Button variant="destructive-outline" onClick={() => setConfirm('wipe')}>
            Abmelden und Daten von diesem Gerät löschen
          </Button>
          <Button variant="destructive-outline" onClick={() => setDeleteOpen(true)}>
            Konto und alle Daten endgültig löschen
          </Button>
        </CardActions>
      </Section>
      <Dialog open={deleteOpen} onOpenChange={(o) => !o && closeDelete()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konto löschen?</DialogTitle>
            <DialogDescription>
              Alle Einträge, Meals, Fotos und Ziele werden auf dem Server und auf diesem Gerät gelöscht. Das
              lässt sich nicht rückgängig machen. Lade vorher unter „Daten & Sync“ eine Sicherung herunter.
            </DialogDescription>
          </DialogHeader>
          <form
            id="delete-account"
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              if (deletePassword && !leaving) void deleteAccount();
            }}
          >
            <DialogBody>
              <UsernameHint email={session.user.email} />
              <TextField
                label="Passwort zur Bestätigung"
                type="password"
                autoComplete="current-password"
                enterKeyHint="go"
                value={deletePassword}
                onChange={setDeletePassword}
              />
            </DialogBody>
          </form>
          <DialogFooter>
            <Button variant="outline" disabled={leaving} onClick={closeDelete}>
              Abbrechen
            </Button>
            <Button
              type="submit"
              form="delete-account"
              variant="destructive"
              disabled={!deletePassword}
              busy={leaving}
            >
              Konto endgültig löschen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && closeConfirm()}
        title={confirm === 'wipe' ? 'Gerätedaten löschen?' : 'Abmelden?'}
        description={
          uploadFailed
            ? 'Hochladen nicht möglich. Was noch nicht hochgeladen ist, geht verloren.'
            : confirm === 'wipe'
              ? wipeWarning(local)
              : pending > 0
                ? `Deine Daten bleiben auf diesem Gerät; ${fmt0(pending)} ${pending === 1 ? 'Änderung wird' : 'Änderungen werden'} nach der nächsten Anmeldung hochgeladen.`
                : 'Deine Daten bleiben auf diesem Gerät.'
        }
        confirmLabel={
          uploadFailed ? 'Trotzdem löschen' : confirm === 'wipe' ? 'Löschen und abmelden' : 'Abmelden'
        }
        destructive={confirm === 'wipe'}
        onConfirm={leave}
      />
    </Page>
  );
}

/**
 * "Passwort ändern" (plan V4): current and new password, "Speichern". Other devices are signed out by
 * the server; the toast says so.
 */
function PasswordDialog({
  open,
  onOpenChange,
  email,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string;
  /** After the server took the new password (the other devices are signed out now). */
  onChanged: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* A new form per opening starts empty. */}
        <PasswordForm
          key={String(open)}
          email={email}
          onClose={() => onOpenChange(false)}
          onChanged={onChanged}
        />
      </DialogContent>
    </Dialog>
  );
}

function PasswordForm({
  email,
  onClose,
  onChanged,
}: {
  email: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, run } = useSubmitting();
  const nextValid = credentialsSchema.shape.password.safeParse(next).success;
  const valid = current.length > 0 && nextValid;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    void run(async () => {
      await endpoints.changePassword(current, next);
      notify.success('Passwort geändert. Andere Geräte wurden abgemeldet');
      onChanged();
      onClose();
    });
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Passwort ändern</DialogTitle>
      </DialogHeader>
      <form id="change-password" className="contents" onSubmit={submit}>
        <DialogBody>
          <UsernameHint email={email} />
          <TextField
            label="Aktuelles Passwort"
            name="current-password"
            type="password"
            autoComplete="current-password"
            enterKeyHint="next"
            autoFocus
            value={current}
            onChange={setCurrent}
          />
          <TextField
            label="Neues Passwort"
            name="new-password"
            type="password"
            autoComplete="new-password"
            enterKeyHint="done"
            hint="Mindestens 8 Zeichen"
            value={next}
            onChange={setNext}
          />
        </DialogBody>
      </form>
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>
          Abbrechen
        </Button>
        <Button type="submit" form="change-password" disabled={!valid} busy={busy}>
          Speichern
        </Button>
      </DialogFooter>
    </>
  );
}

/** A short name for a browser's user agent ("iPhone · Safari"), the raw string as fallback. */
function describeAgent(ua: string | null): string {
  if (!ua) return 'Unbekanntes Gerät';
  const device = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Macintosh/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua) && !/Chromium/.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : null;
  const parts = [device, browser].filter((p): p is string => p !== null);
  return parts.length ? parts.join(' · ') : ua.slice(0, 40);
}
