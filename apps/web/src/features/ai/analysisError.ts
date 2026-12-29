import { errorMessage, OfflineError, TimeoutError } from '@/lib/api';

/** Why an analysis of an editor (never queued) failed; `action`: the words of its button. */
export const analysisError = (e: unknown, action: string): string =>
  e instanceof OfflineError
    ? `Offline. ${action} geht nur mit Verbindung`
    : e instanceof TimeoutError
      ? 'Die Analyse hat zu lange gedauert'
      : errorMessage(e);
