import { useNavigate } from '@tanstack/react-router';
import { useLeaveGuard } from '@/hooks/useLeaveGuard';

/**
 * `useLeaveGuard` of a settings form with a footer "Speichern" (goals, profile): `close()` after saving goes
 * back to the page that opened the form, else to `fallback`.
 */
export function useSettingsForm(dirty: boolean, fallback: '/more') {
  const navigate = useNavigate();
  return useLeaveGuard(dirty, () => void navigate({ to: fallback, ignoreBlocker: true }));
}
