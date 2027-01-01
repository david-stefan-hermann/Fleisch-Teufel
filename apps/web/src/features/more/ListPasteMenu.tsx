import { useNavigate } from '@tanstack/react-router';
import { HeadMenu } from '@/components/HeadMenu';
import type { SportPaste } from '@/db/clipboard';
import { useListPaste, type PasteList } from './useListPaste';

/** The list's page title, which names its menu. */
const TITLE: Record<PasteList, string> = {
  meals: 'Meals',
  foods: 'Eigene Lebensmittel',
  trainings: 'Trainings',
  sports: 'Eigene Sportarten',
};

/**
 * The paste of Mehr → Meals, Eigene Lebensmittel, Trainings and Eigene Sportarten (one piece for all four, so
 * they look and behave the same): the head's ⋯ (`HeadMenu`) with the one item „„…“ als neues … einfügen“, shown only while
 * the clipboard holds something this list takes (`mealSource`, `ownFoodSource` while its own food still
 * exists, `trainingClipboard`, `sportPaste`); paste always lives in a ⋯, never as a head icon (plan
 * 2026-12-koepfe-ein-menue, H1 "Paste"). The item opens the list's "new" editor prefilled with it under the
 * same name; nothing is stored until "Speichern", and an untouched copy leaves without a question.
 * The editor of a sport is the dialog of its page: `onPasteSport` opens it.
 */
export function ListPasteMenu({
  list,
  onPasteSport,
}:
  | { list: Exclude<PasteList, 'sports'>; onPasteSport?: never }
  | { list: 'sports'; onPasteSport: (sport: SportPaste) => void }) {
  const navigate = useNavigate();
  const item = useListPaste(list, (target) => navigate(target as never), onPasteSport);
  if (!item) return null;
  return (
    <HeadMenu
      label={`Aktionen für ${TITLE[list]}`}
      size="page"
      items={[{ kind: 'paste', label: item.label, onSelect: item.paste }]}
    />
  );
}
