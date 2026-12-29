import { uuidv7 } from '@ft/shared';
import { useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDb } from '@/app/session';
import { pruneVisitDrafts, type DraftStore, type EditorDraftBase } from '@/db/editorDraft';
import { readLogVisit, writeLogVisit } from '@/lib/logVisit';

/**
 * The visit of a page that logs a saved thing (`lib/logVisit.ts`): the slot of what is changed for this entry
 * only. `isHere` (outside the component) tells the page from every other one: the router already names the next
 * page while this one still shows, and only a replaced entry of this page takes the visit along.
 */
export function useLogVisit<D extends EditorDraftBase>(
  drafts: DraftStore<D>,
  isHere: (location: { pathname: string; search: object }) => boolean,
): string {
  const db = useDb();
  const entry = useRouterState({
    select: (s) => (isHere(s.location) ? s.location.state.__TSR_key : undefined),
  });
  const [visit] = useState(() => readLogVisit(entry) ?? uuidv7());
  useEffect(() => {
    if (entry) writeLogVisit(visit, entry);
  }, [visit, entry]);
  useEffect(() => void pruneVisitDrafts(db, drafts, visit), [db, drafts, visit]);
  return visit;
}
