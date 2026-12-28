# Bolus-Regeln ändern: der Ablauf

Wie eine Bolus-Regel von der Entscheidung bis in die App kommt. Gilt für jede Sitzung, die Regeln, ihr Dokument oder
`packages/shared/src/bolus.ts` anfasst. Die Regeln selbst stehen in [`bolus-regeln.md`](bolus-regeln.md), die Oberfläche in
[`features/bolus.md`](features/bolus.md).

## Die Kette

**Google Sheet → `docs/bolus-regeln.md` → `packages/shared/src/bolus.ts`**

| Schritt | Wer                            | Liest                       | Schreibt                               |
| ------- | ------------------------------ | --------------------------- | -------------------------------------- |
| 1       | Regel-Sitzung (mit dem Nutzer) | Pumpendaten, Quellen, Sheet | Google Sheet                           |
| 2       | dieselbe Regel-Sitzung         | Google Sheet                | `docs/bolus-regeln.md`                 |
| 3       | App-Sitzung                    | `docs/bolus-regeln.md`      | `bolus.ts`, Tests, `features/bolus.md` |

Nie in die andere Richtung, nie einen Schritt überspringen.

## Schritt 1: Regel im Sheet ändern

- Einzige Quelle ist das Google Sheet „Pumpenprofil t:slim“, Reiter „Bolus-Regeln v…“. Dort entscheidet der Nutzer.
- Jede Änderung ist eine neue Version: ein Block „v…“ unter dem geltenden Stand, mit den Spalten Bedingung, Aktion, Gilt
  für, Schlüssel, Gegenüber der Vorversion, Grundlage und **Text in der App**.
- Vorrang der Grundlagen: 1. die Diabetesberatung des Nutzers, 2. seine eigenen Daten, 3. Recherche.
- Die Regel darf ausführlich sein, der Text in der App so kurz wie möglich. Eine Regel kann auch ganz ohne Text in der
  App gelten oder nur im Sheet stehen.
- Erst wenn der Nutzer den Block bestätigt hat, geht es weiter.

## Schritt 2: `docs/bolus-regeln.md` erneuern

Die Regel-Sitzung überträgt den bestätigten Block:

- Kopf: neue Version, Datum des Dokuments, „Im Code“ bleibt auf der alten Version.
- Jeder Wert steht mit festem Schlüssel in einer Tabelle (Spalte „Wert“). Der Schlüssel ist derselbe wie im Sheet und im Code.
- Jeder Text, den die App zeigt, steht wörtlich im Abschnitt „Texte in der App“.
- **Keine persönlichen Daten:** keine Blutzuckerwerte, Mahlzeiten, Pumpeneinstellungen, keine Namen aus Praxis oder
  Beratung. Als Grundlage steht dann „eigene Festlegung“ oder eine öffentliche Quelle. Das Repo ist öffentlich.
- Am Ende Sheet und Dokument Zeile für Zeile vergleichen.

## Schritt 3: „Aktualisiere die Pumpenregeln“

Das ist der Auftrag an eine App-Sitzung. Sie

1. liest `docs/bolus-regeln.md` ganz und vergleicht Version und jeden Schlüssel mit `bolus.ts`,
2. hängt eine neue Version an `BOLUS_RULES` an (alte Versionen nie ändern, sie gelten für alte Tage weiter),
3. übernimmt Werte und Texte genau aus dem Dokument,
4. passt Tests und `features/bolus.md` an,
5. setzt im Kopf des Dokuments „Im Code“ auf die neue Version und trägt „Gilt ab“ ein (Tag des Deploys).

Die App-Sitzung öffnet das Sheet nicht und entscheidet keine Regel. Fehlt ein Wert, widerspricht sich etwas oder braucht
der Code eine Zahl, die nicht im Dokument steht: anhalten und dem Nutzer melden, nichts erfinden. Kein Wert steht nur
im Code.

## Wenn die App etwas Neues braucht

Die App-Sitzung schreibt die offene Frage in den Abschnitt „Noch nicht festgelegt“ von `bolus-regeln.md` (Schlüssel und
Frage, ohne Wert). Sie gilt erst, wenn sie über Schritt 1 und 2 zurückkommt.

## Was nie ins Repo kommt

`docs/research/medizinisch/` (Auswertungen, Notizen, Bedarfslisten für die Regel-Sitzung) ist von Git ausgenommen und
bleibt es. In verfolgten Dateien wird daraus nicht zitiert.
