/**
 * The hidden e-mail field of a password form: password managers file the new password under this
 * account. Not visible, not focusable.
 */
export function UsernameHint({ email }: { email: string }) {
  return <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />;
}
