import { Callout } from '@/components/Callout';
import { credentialsSchema } from '@ft/shared';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useSessionContext } from '@/app/session';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/Field';
import { TextLink } from '@/components/tappable';
import { usePageTitle } from '@/hooks/usePageTitle';
import { endpoints, errorMessage } from '@/lib/api';
import { BrandHeader } from '@/components/BrandHeader';

export function LoginPage() {
  const { session, needsReauth, serverInfo, signIn } = useSessionContext();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(session?.user.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  /** A failure of the server (wrong password, offline); a mistake in a field stands at the field. */
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: 'email' | 'password'; text: string } | null>(null);
  // After a successful submit the page navigates itself (register → onboarding).
  const [done, setDone] = useState(false);
  usePageTitle(mode === 'login' ? 'Anmelden' : 'Konto erstellen');

  if (done) return null;
  if (session && !needsReauth) return <Navigate to="/" />;
  const canRegister = serverInfo?.registrationOpen ?? false;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldError(null);
    if (mode === 'register') {
      const v = credentialsSchema.safeParse({ email, password });
      if (!v.success) {
        setFieldError(
          v.error.issues[0]?.path[0] === 'password'
            ? { field: 'password', text: 'Mindestens 8 Zeichen' }
            : { field: 'email', text: 'Keine gültige E-Mail-Adresse' },
        );
        return;
      }
    }
    setBusy(true);
    try {
      const { user } =
        mode === 'login' ? await endpoints.login(email, password) : await endpoints.register(email, password);
      setDone(true);
      signIn(user);
      await navigate({ to: mode === 'register' ? '/onboarding' : '/' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-dvh">
      <div aria-hidden className="page-pattern" data-strength="strong" />
      <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-6 pt-[var(--safe-top)] pb-[var(--safe-bottom)]">
        <BrandHeader size="lg" className="mb-8">
          <p>
            {needsReauth
              ? 'Melde dich erneut an, um weiter zu synchronisieren.'
              : 'Dein Ernährungstagebuch: offline auf dem Gerät, synchron auf deinem Server.'}
          </p>
        </BrandHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <TextField
            id="email"
            label="E-Mail"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            enterKeyHint="next"
            spellCheck={false}
            autoCapitalize="none"
            placeholder="du@example.com"
            value={email}
            onChange={setEmail}
            error={fieldError?.field === 'email' ? fieldError.text : undefined}
            required
          />
          <TextField
            id="password"
            label="Passwort"
            name="password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            enterKeyHint="go"
            value={password}
            onChange={setPassword}
            hint={mode === 'register' ? 'Mindestens 8 Zeichen' : undefined}
            error={fieldError?.field === 'password' ? fieldError.text : undefined}
            required
            minLength={mode === 'register' ? 8 : undefined}
          />
          {error && <Callout tone="error">{error}</Callout>}
          <Button type="submit" size="lg" busy={busy}>
            {mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
          </Button>
          {(canRegister || mode === 'register') && (
            <TextLink
              className="justify-self-center"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError(null);
                setFieldError(null);
              }}
            >
              {mode === 'login' ? 'Neues Konto erstellen' : 'Ich habe schon ein Konto'}
            </TextLink>
          )}
        </form>
      </main>
    </div>
  );
}
