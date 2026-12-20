# Recherche und Berichte

Der eine Ort für Recherche, Studienberichte und Marktvergleiche. Neue Recherche landet immer hier: der Bericht als
`<yyyy-mm>-<thema>.md`, Rohnotizen unter `notizen/<thema>/`.

| Datei                             | Thema                                                                          | Datum      | Notizen                   | Plan, der darauf beruht                             |
| --------------------------------- | ------------------------------------------------------------------------------ | ---------- | ------------------------- | --------------------------------------------------- |
| `2026-10-marktvergleich.md`       | Workflows anderer Tracker, Nutzerkritik, Ableitungen, Liste „Nicht bauen“      | 2026-10-24 | keine                     | umgesetzt im Oktober 2026 (Plan nicht mehr im Repo) |
| `2026-11-kalorien-makrobedarf.md` | Energiebedarf, Defizit, Muskelaufbau, Eiweiß, Fett und Kohlenhydrate (Evidenz) | 2026-11-15 | `notizen/` (fünf Dateien) | `docs/plans/2026-11-bedarfsrechnung.md`             |

`medizinisch/`: nur lokal, über `.git/info/exclude` ausgeschlossen, nie committen, nie hochladen.

## Entfernte Pläne

Umgesetzte Pläne und alte Mockups werden aus `docs/plans` entfernt, sobald AGENTS.md und der Code den Stand
beschreiben; die Git-Historie behält sie.

```bash
git log --diff-filter=D --name-only -- docs/plans    # listet entfernte Pläne mit dem Commit, der sie entfernt hat
git show <commit>^:docs/plans/<datei>                 # holt eine Datei aus dem Stand vor diesem Commit zurück
```
