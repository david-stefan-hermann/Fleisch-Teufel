# Kopiertes in eine neue Mahlzeit einfügen

Stand 2026-12-16, umgesetzt (nicht gepusht).

**Wunsch:** Im Tagebuch soll sich bei „Mahlzeit hinzufügen“ eine kopierte Mahlzeit oder ein kopiertes Lebensmittel in
eine neue Mahlzeit einfügen lassen, die es noch nicht gibt. Bisher ging das nur in vorhandene Mahlzeiten und in die
Karte eines leeren Tages.

**Lösung:** Rechts neben „Mahlzeit hinzufügen“ steht das Einfügen-Symbol der Mahlzeitenköpfe (`PasteButton`), solange
Essen in der Zwischenablage liegt. Ein Tipp beginnt die neue Mahlzeit. Kein Mockup: kein neues Element, Vorbild ist der
Kopf jeder Mahlzeit.

- Name und Uhrzeit wie bei jeder neuen Mahlzeit (`prepareMealTarget` mit `dm: 'new'`): der nächste freie Standardname,
  heute die aktuelle Zeit, an anderen Tagen die übliche Zeit des Namens. Der Name der kopierten Mahlzeit wird nicht
  übernommen, wie bei der Karte eines leeren Tages.
- Meldung „… in neue Mahlzeit „<Name>“ eingetragen“ mit „Rückgängig“ (Wortlaut wie beim Ziehen in eine neue Mahlzeit).
- Kopierte Trainings zeigen das Symbol nicht; während des Ziehens ist es weg.

**Test:** `apps/web/e2e/day-meals.spec.ts` (einzelnes Lebensmittel, ganze Mahlzeit, Rückgängig, Lage des Symbols).
