# Teufel-Icons in der App (Runde 14, Teil 3)

Stand 2026-12-15. Entscheidung des Nutzers zu Mockup v2
(http://10.69.69.230:25591/fleisch-teufel-mockups/teufel-icons-v2.html, Datei
`/projects/Server Sachen/corporate-design/fleisch-teufel-mockups/teufel-icons-v2.html`, bewusst nicht im Repo):

- Muster überall im Seitenhintergrund (v1 I1) und oben zusätzlich kräftiger, nach unten auslaufend (v1 I2).
- Zeichnungen statt der Standard-Icons auf der Seite „Mehr“, Zuordnung wie im Mockup (bestätigt). Schalter
  „Teufel-Icons“ unter Mehr → Aussehen, Standard an. Der Schalter gilt nur für die Icons, nicht für das Muster.
- Anmeldung und Registrierung mit kräftigem Muster (I5).
- Keine Zeichnungen in leeren Zuständen (I3 abgelehnt).
- Rechte: Annabell (Zeichnerin) ist einverstanden, dass die Zeichnungen in Repo und Image liegen. Sie stehen **nicht**
  unter der MIT-Lizenz: alle Rechte vorbehalten, keine Weiterverwendung durch andere (siehe Block 1).

Allgemein: CLAUDE.md lesen. Ein Commit je Block, `pnpm lint`, `pnpm typecheck`, betroffene Tests. Code, Kommentare,
Commits englisch, UI deutsch, nie Gedankenstriche (— –). React-Compiler-Regeln. Keine Erklärtexte im UI.

## Zuordnung (bestätigt)

| Zeile unter „Mehr“      | heute (lucide)  | Zeichnung (`icons-neu/<name>.svg`) |
| ----------------------- | --------------- | ---------------------------------- |
| Ziele                   | Target          | pyramide-1                         |
| Profil                  | User            | hoerner-1                          |
| Mahlzeiten-Namen        | ListOrdered     | dreizack-1                         |
| Tagesbeginn             | Sunrise         | sanduhr-1                          |
| Kreatin                 | Droplet         | blitz-1                            |
| Eigene Lebensmittel     | Salad           | kohle-1                            |
| Meals                   | UtensilsCrossed | flamme-1                           |
| Trainings               | Dumbbell        | schwert-2                          |
| Assistent               | Mic             | daemonenschaedel-1                 |
| Erinnerung              | BellRing        | ouroboros-1                        |
| Schritte                | Footprints      | fluegel-5                          |
| Aussehen                | Palette         | auge-1                             |
| Daten & Synchronisation | Database        | wolke-1                            |
| Papierkorb              | Trash2          | asche-1                            |
| Konto                   | UserCog         | schluessel-1                       |
| Über Fleisch-Teufel     | Info            | auge-pyramide-1                    |

Quellen: `/projects/Server Sachen/corporate-design/icons-neu/` (Zeichnungen, `fill="currentColor"`, potrace) und
`/projects/Server Sachen/corporate-design/konzept/fleisch-teufel/muster-kachel.svg` (nahtlose Kachel 512 × 330,24, einfarbig,
gebaut von `konzept/fleisch-teufel.py`). Byte für byte übernehmen: nicht bearbeiten, nicht mit svgo oder
anderen Werkzeugen verkleinern (Begründung in Block 1).

## Block 1: Dateien und Lizenz

- Ordner `apps/web/src/assets/teufel/` (neben `assets/fonts/`) mit den 16 SVGs der Zuordnung und `muster-kachel.svg`,
  per `cp` aus den Quellen, Dateinamen unverändert. Abnahme: `sha256sum` der Kopien gleich den Quellen.
- Dazu `apps/web/src/assets/teufel/LICENSE` (Deutsch und Englisch): Die Zeichnungen und das Muster sind von Annabell,
  © 2026, alle Rechte vorbehalten. Sie sind nicht Teil der MIT-Lizenz des Projekts. Erlaubt ist nur die Nutzung als
  Teil der App Fleisch-Teufel, wie sie aus diesem Repository gebaut und von David Hermann betrieben wird. Nicht erlaubt
  ohne schriftliche Erlaubnis: kopieren, bearbeiten, weitergeben, in anderen Projekten, Produkten oder Forks verwenden,
  daraus Eigenes ableiten (auch nicht zum Trainieren von Modellen). Ein Fork des Codes muss die Dateien entfernen oder
  ersetzen. (Vollständiger Name der Zeichnerin: wenn der Nutzer ihn nennt, einsetzen, sonst „Annabell“.) Die Datei hat
  keine Endung: Prettier und ESLint fassen sie nicht an, Vite baut sie nicht ins Bundle (nur importierte Dateien).
- Root-`LICENSE`: unter dem MIT-Text ein kurzer Absatz „Exception“ (die Datei ist englisch): die MIT-Lizenz gilt nicht
  für `apps/web/src/assets/teufel/`, dort gilt die eigene `LICENSE`. `README.md`: im Abschnitt „Datenquellen &
  Lizenzen“ ein Punkt vor dem letzten („**Zeichnungen und Muster**: Annabell, alle Rechte vorbehalten, nicht MIT, siehe
  `apps/web/src/assets/teufel/LICENSE`“), im Abschnitt „Lizenz“ (heute „MIT, siehe LICENSE. Kein Medizinprodukt.“)
  ein Satz zur Ausnahme. `docs/logo/README.md` (englisch, beschreibt heute nur das App-Logo): neuer Abschnitt
  „Devil drawings“ mit Herkunft (Corporate Design, Annabell, potrace), Ablage, Verweis auf die Lizenzdatei und der
  Regel „never edit, never optimise, copy byte for byte“.
- `features/more/AboutPage.tsx`: unter dem Satz „… Open Source (MIT-Lizenz).“ ein zweiter in gleicher Art:
  „Zeichnungen: Annabell, alle Rechte vorbehalten.“ (Angabe über die Inhalte, keine Bedienerklärung; das Image
  enthält die Zeichnungen, aber nicht die Lizenzdatei.)
- `package.json` `license` bleibt `MIT`. Im CI gibt es keinen Lizenzprüfer (`.github/workflows` geprüft), es kann also
  nichts anschlagen.
- Keine Optimierung (kein svgo): svgo ist im Repo nicht installiert, die Kachel ist roh 129 kB und gzip etwa 50 kB
  (der Server komprimiert `image/svg+xml` mit `compress()`, Assets unter `/assets/` sind `immutable`), die 16 Icons
  zusammen rund 122 kB roh. Der Gewinn wäre klein, das Risiko (Pfade gerundet, `<use>` der Kachel umgebaut) und die
  Regel „nicht bearbeiten“ sprechen dagegen.

## Block 2: Muster im Hintergrund

Befund im Code (Stand 2026-12-15), danach richtet sich der Ort:

- Gescrollt wird das Fenster, kein innerer Container. Alle angemeldeten Seiten rendern `components/Page.tsx`
  (geprüft für jede Route in `app/router.tsx`, auch `OnboardingPage`, `PageSkeleton`, `NotFoundPage`); `AuthedLayout`
  hat keine eigene DOM-Hülle (`AssistantProvider`, `AddSheetProvider` rendern nur Kontext), `TabBar` liegt außerhalb
  von `Page` (`fixed`, `z-40`). Der Wurzel-`div` von `Page` (`flex min-h-dvh flex-col`) ist so hoch wie die Seite: das
  ist der eine Ort für die Ebene.
- `html` und `body` haben beide `background: var(--background)` (`index.css`, `@layer base`).
- Halbdurchsichtig über dem Seitengrund liegen: der sticky Kopf von `Page` (`bg-background/85`, mit Blur
  `bg-background/70`, `backdrop-blur-md`, `z-30`), `PageFooter` (`bg-background/90`, Blur, `z-20`) und `TabBar`
  (`bg-background/90`, Blur). Dort schimmert das Muster gedämpft und verwischt durch; das bleibt so (keine Änderung
  dieser Flächen).
- Deckend sind `Section` (`bg-card`), Dialoge, Sheets (`DrawerContent`) und `FullscreenOverlay` (Portal,
  `fixed inset-0 z-50 bg-background`, rendert kein `Page`): dort ist nie Muster, ohne Zutun.
- Störend wären die Listen direkt auf dem Seitengrund mit `SwipeToDelete contentClassName="bg-background"`
  (`MealsPage`, `TrainingsPage`, `CreatinePage`): jede Zeile wäre ein deckender Streifen über dem Muster.
- Kamera: `PhotoPage` (Schritt Kamera mit `CameraStep`) und `ScanPage` (`BarcodeScanner`) sind normale `Page`s mit dem
  Kamerabild als Kasten im Inhalt.

Umsetzung:

- Tokens in `index.css` neben den übrigen: `:root { --pattern: 6%; --pattern-top: 16%; }`,
  `:root.dark { --pattern: 9%; --pattern-top: 22%; }` (Werte aus dem Mockup).
- Eine Klasse `.page-pattern` in `index.css` (nicht `@layer base`, wie `.wheel`), **ein** Element mit **einer**
  Maske, Band und Fläche als zwei Hintergründe übereinander (gleiche Mischung wie die zwei Pseudo-Elemente des
  Mockups, aber die Zeichnungen des Bands liegen garantiert auf denen der Fläche, und es gibt nur eine Maskenfläche):

  ```css
  .page-pattern {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    --band-from: calc(var(--safe-top) + 3.5rem); /* below the title bar of `Page` */
    background:
      linear-gradient(
          color-mix(in oklch, var(--primary) var(--pattern-top), transparent) var(--band-from),
          transparent calc(var(--band-from) + 260px)
        )
        no-repeat,
      color-mix(in oklch, var(--primary) var(--pattern), transparent);
    -webkit-mask: url('./assets/teufel/muster-kachel.svg') 0 0 / 300px auto repeat;
    mask: url('./assets/teufel/muster-kachel.svg') 0 0 / 300px auto repeat;
  }
  .page-pattern[data-strength='strong'] {
    background: color-mix(in oklch, var(--primary) 12%, transparent);
  }
  @media print, (forced-colors: active) {
    .page-pattern {
      display: none;
    }
  }
  ```

  Das Band beginnt unter der Titelzeile, nicht am Seitenrand wie im Mockup: in der App liegt dort der halbdeckende
  Kopf, der die kräftigste Stelle sonst verschluckt. Auf Seiten mit `headerExtra` (Tagebuch mit Wochenleiste, Suche
  mit Tabs) liegt der obere Teil des Bands trotzdem unter dem Kopf; das im Screenshot ansehen (siehe Prüfung).
  Die relative URL in `index.css` löst Vite auf wie die Schriften (`./assets/fonts/…`): Datei mit Hash unter
  `dist/assets/`, größer als `assetsInlineLimit` (4 kB), also kein Data-URI. Kein Import in TS nötig.

- `body` in `@layer base` bekommt `isolation: isolate`. Grund: `z-index: -1` ohne eigenen Stapelkontext malt die Ebene
  im Kontext von `html` unter den Hintergrund von `body`, sie wäre unsichtbar. **Nicht** `isolate` oder `z-0` auf den
  Wurzel-`div` von `Page` setzen: dann läge alles in `Page` unter der `TabBar` (`z-40`), auch das `DragOverlay` des
  Tagebuchs (`DiaryDnd`, nicht per Portal), das heute über der Tab-Leiste schwebt.
- `Page.tsx`: Wurzel-`div` bekommt `relative`; erstes Kind `{pattern && <div aria-hidden className="page-pattern" />}`.
  Neue Prop `pattern?: boolean` (Standard `true`). `PhotoPage` übergibt `pattern={preview || typing}` (kein Muster,
  solange das Kamerabild zu sehen ist; Vorschau und Formular wie jede Seite), `ScanPage` `pattern={false}`.
  Die Ebene scrollt mit (absolut im Seiten-`div`, das mit dem Fenster scrollt) und reicht über die volle Seitenhöhe.
- Anmeldung/Registrierung (`features/auth/LoginPage.tsx`, eine Seite mit Umschalter, kein `Page`): der `main` ist
  `max-w-sm`; deshalb eine äußere Hülle `<div className="relative min-h-dvh">` mit
  `<div aria-hidden className="page-pattern" data-strength="strong" />` und darin der bisherige `main` (Klassen
  unverändert). 12 %, kein Band.
- Listen auf dem Seitengrund: `SwipeToDelete` bekommt statt `contentClassName="bg-background"` eine Prop `onPage`
  (Zeilen außerhalb einer Karte). Mit `onPage` ist die gleitende Schicht in Ruhe durchsichtig und nur
  `bg-background`, solange sie verschoben ist (`offset !== 0 || dragging`); die roten und grauen Aktionen sind in Ruhe
  ohnehin `invisible`. Die drei Aufrufer umstellen, die Prop `contentClassName` bleibt für andere Zwecke. CLAUDE.md
  („Lists: … `contentClassName="bg-background"` for rows outside a card“) entsprechend ändern.
- Kein Schalter für das Muster (Entscheidung des Nutzers). Keine Animation, also nichts für `prefers-reduced-motion`.
- `forced-colors` und Druck: die Medienregel oben (es gibt heute keine `@media print` in `index.css`, nur einen
  `forced-colors`-Block; die neue Regel steht für sich).
- CSP (`apps/api/src/app.ts`, `secureHeaders`): `img-src 'self' data: blob:` deckt Masken-Bilder (CSS-Bilder fallen
  unter `img-src`), `style-src 'self' 'unsafe-inline'` deckt `style`-Attribute. Nichts zu ändern.
- Offline: `vite.config.ts` `injectManifest.globPatterns` enthält `svg`, die gehashten Dateien unter `dist/assets/`
  kommen in den Precache (Grenze 4 MB). Abnahme: `grep muster-kachel apps/web/dist/sw.js` nach `pnpm --filter @ft/web
build`.
- Leistung: eine maskierte Fläche über die ganze Seitenhöhe. In Chromium mit CPU-Drosselung 4× auf einem langen
  Tagebuch scrollen (Performance-Profil: keine langen Paint-Frames beim Scrollen). Auf dem iPhone sieht es der Nutzer
  bei der Abnahme; ruckelt es dort, erst melden, nicht eigenmächtig umbauen.
- Tests: `e2e/appearance.spec.ts` prüft heute `getComputedStyle(document.body).backgroundColor`, das bleibt gültig
  (`body` behält seinen Hintergrund). Neuer E2E-Schritt: auf `/` hat `.page-pattern` eine berechnete
  `mask-image`/`-webkit-mask-image` mit `muster-kachel`, auf `/login` `data-strength="strong"`, auf `/photo` (Kamera)
  keine `.page-pattern`. Ein Komponenten-Test für `SwipeToDelete onPage` (in Ruhe ohne `bg-background`).
  Screenshots hell und dunkel von Tagebuch, Mehr, Meals, Anmeldung ansehen und mit dem Mockup vergleichen.

## Block 3: Icons unter „Mehr“ mit Schalter

- `lib/teufelIcons.ts`: die 16 Zeichnungen per Import (`import pyramide1 from '@/assets/teufel/pyramide-1.svg'`,
  Typ `string` aus `vite/client`, in Vitest ebenfalls ein Pfad) in einer Tabelle
  `TEUFEL_ICONS: Record<TeufelIconName, string>`; `TeufelIconName` ist die Union der 16 Dateinamen ohne Endung.
  Vier Dateien sind kleiner als 4 kB (`blitz-1`, `wolke-1`, `flamme-1`, `fluegel-5`) und werden von Vite als Data-URI
  eingebettet (URL-kodiert, mit Leerzeichen und einfachen Anführungszeichen): deshalb die URL immer mit
  `JSON.stringify` in doppelte Anführungszeichen setzen, nie `url(${src})` ohne.
- `components/TeufelIcon.tsx`: `<span aria-hidden data-teufel-icon={name} className={cn('teufel-icon', className)}
style={{ '--teufel-src': `url(${JSON.stringify(TEUFEL_ICONS[name])})` } as CSSProperties} />`. In `index.css`:
  `.teufel-icon { display: inline-block; flex-shrink: 0; background-color: currentColor; -webkit-mask:
var(--teufel-src) center / contain no-repeat; mask: var(--teufel-src) center / contain no-repeat; }` und im
  bestehenden `@media (forced-colors: active)`-Block `.teufel-icon { forced-color-adjust: none; background-color:
CanvasText; }` (sonst ersetzt der Kontrastmodus `currentColor` als Hintergrund durch `Canvas`, das Icon
  verschwindet). Größe und Farbe kommen per Klasse (`size-7 text-primary`).
- `features/more/MorePage.tsx` `Row`: heute `icon: ReactNode` mit `[&>svg:first-child]:size-5
[&>svg:first-child]:text-muted-foreground` am Link. Neu: Props `icon: LucideIcon` und `teufel: TeufelIconName`; die
  Zeile rendert immer einen Platz `<span className="grid size-7 shrink-0 place-items-center">` mit entweder
  `<TeufelIcon name={teufel} className="size-7 text-primary" />` (Schalter an) oder `<Icon className="size-5
text-muted-foreground" aria-hidden />` (aus). Damit steht die Beschriftung in beiden Fällen an derselben Stelle
  (wie `.std`/`.ft` im Mockup, beide 28 px breit); gegenüber heute rückt sie bei lucide 8 px nach rechts. Die
  Zeilenhöhe bleibt `min-h-14` aus `rowClass` (56 px, 28 px passen). Die Arbitrary-Selektoren am Link entfallen.
  Keine neuen Hover-Klassen; die Lint-Regel (`no-restricted-syntax`: `hover:bg-accent`, `underline`) wird nicht
  berührt.
- Schalter in `lib/appearance.ts` nach dem Vorbild `ft.assistant.button`: Konstante `TEUFEL_ICONS_KEY =
'ft.teufelIcons'`, gelesen mit `read(KEY, ['on', 'off'], 'on') === 'on'`, `setTeufelIcons(on: boolean)` schreibt
  über `write(KEY, on ? 'on' : 'off', on)` (Standard an entfernt den Schlüssel), `Appearance.teufelIcons: boolean`,
  `resolveAppearance` bekommt einen letzten optionalen Parameter `teufelIcons = true` (die bestehenden Aufrufe in
  `test/lib.test.ts` bleiben gültig), Modulvariable und `update()` entsprechend, Doc-Kommentar oben ergänzen.
- Mehr → Aussehen (`AppearancePage.tsx`, Abschnitte heute: „Darstellung“, „Tagebuch“, „Assistent“ (nur mit
  Assistent), „App-Icon“): die Zeile kommt in den Abschnitt „Darstellung“ unter die Theme-Auswahl, genau wie die
  Zeile „Schwebender Knopf“ in `SkinPicker.tsx`: `<div className="flex min-h-14 items-center gap-3 border-t
border-border/70 px-4 py-2"><label htmlFor="teufel-icons" className="min-w-0 flex-1 font-medium">Teufel-Icons</label>
<Switch id="teufel-icons" checked={a.teufelIcons} onCheckedChange={setTeufelIcons} /></div>`. Kein Erklärtext.
- `/more`, Zeile „Aussehen“: an den bestehenden Hinweis-String als letztes ` · Standard-Icons` anhängen, nur wenn
  `look.teufelIcons` falsch ist.
- Tests: `test/lib.test.ts` (Standard an, aus schreibt `off`, an entfernt den Schlüssel), `test/components.test.tsx`
  (`TeufelIcon` setzt `data-teufel-icon` und `--teufel-src`; `jsdom` kennt `mask` nicht, also nicht auf `mask`
  prüfen). E2E in `e2e/appearance.spec.ts`: auf `/more` zeigt die Zeile „Aussehen“ `[data-teufel-icon="auge-1"]`;
  Schalter „Teufel-Icons“ aus, zurück auf `/more`: kein `[data-teufel-icon]`, die Zeile nennt „Standard-Icons“;
  nach `page.reload()` bleibt es aus. Die Zeile „Assistent“ gibt es nur mit `assistantEnabled`, deshalb nie die
  Anzahl der Icons prüfen. Lauf: `PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright pnpm e2e
--project=chromium-iphone --workers=2`.

## Block 4: Doku und Push

- CLAUDE.md, Punkt „Appearance“: Schalter „Teufel-Icons“ (`ft.teufelIcons`, Standard an, `/more` nennt
  „Standard-Icons“ nur wenn aus). Neuer kurzer Punkt „Devil drawings and pattern“: Dateien in
  `apps/web/src/assets/teufel/` mit eigener `LICENSE` (nie MIT, nie bearbeiten, nie optimieren); `TeufelIcon` und
  `lib/teufelIcons.ts` sind die einzige Stelle für Zeichnungen; das Muster ist `.page-pattern` im Wurzel-`div` von
  `Page` (`pattern={false}` auf Kameraseiten), `body` `isolation: isolate`, Tokens `--pattern`/`--pattern-top`,
  Anmeldung `data-strength="strong"`, aus in `forced-colors` und Druck. Punkt „Lists“: `onPage` statt
  `contentClassName="bg-background"`.
- `docs/logo/README.md` wie in Block 1.
- Statusblock unten. Push, `gh run watch` bis inklusive `image` grün. Nicht ausrollen (macht die Hauptsitzung).

## Anhang: weitere Zeichnungen (nicht umsetzen, Sammlung für später)

Abgeglichen am 2026-12-15 mit dem ganzen Pool (`icons-neu`, 59 Zeichnungen, gleich in der Nextcloud) und Annabells
Rohzeichnungen (`Hand Drawn Icons Annabell`, keine Motive über den Pool hinaus).

Schon im Pool und passend für weitere Stellen:

| Zeichnung             | Stelle in der App                                                        |
| --------------------- | ------------------------------------------------------------------------ |
| schloss-1 / schloss-2 | „Tag abschließen“ / Tag wieder offen                                     |
| ausrufezeichen-1      | Fehler, abgelehnte Datensätze, Sync-Warnung                              |
| fragezeichen-1        | „Meintest du …“ in der Suche                                             |
| hoellentor-1          | Abmelden                                                                 |
| schaedel-1            | Konto löschen, endgültig löschen                                         |
| asche-2               | Papierkorb leeren                                                        |
| heiligenschein-1      | Tag im Ziel (Wochenrückblick)                                            |
| datenbank-1           | Daten & Synchronisation (heute Wolke; Wolke dann nur für den Sync-Knopf) |
| erde-1 / globus-1     | Online-Suche (Open Food Facts)                                           |
| stecker-1 / stecker-2 | offline / wieder verbunden                                               |
| kette-1               | Zwischenablage, mit einem Meal verknüpft                                 |
| schild-1 / schild-2   | Passwort, Konto-Sicherheit                                               |
| hoellenhund-1         | Erinnerung (Wachhund), Alternative zum Ouroboros                         |

Fehlen im Pool (Wunsch an Annabell), nach Nutzen: Buch oder Schriftrolle (Tab „Tagebuch“), Waage (Tab
„Fortschritt“, Gewicht eintragen), Pergament mit Balken (Tab „Berichte“), Keule oder Teller mit Besteck (Essen
eintragen, Meals), Hantel (Training), Kamera, Barcode, Lupe, Mond (Mahlzeit „Nacht auf …“), Glocke, Fußspuren oder
Hufe, Wassertropfen oder Kessel (Kreatin), Spritze (Bolus), Becher oder Kelch (Getränke), Kalender, Zielscheibe,
Teufelchen mit Mikrofon (Assistent).

## Statusblock

Umgesetzt 2026-12-15 (Opus 5.5):

- Block 1 `a10b4cd`: 16 Zeichnungen und `muster-kachel.svg` per `cp`, `cmp` und `git hash-object` gleich den Quellen;
  `LICENSE` (Deutsch/Englisch, Name vorerst „Annabell“, Nachname folgt), Ausnahme in Root-`LICENSE`, README,
  `docs/logo/README.md` (Abschnitt „Devil drawings“ schon hier statt in Block 4), Satz auf der Seite „Über“.
- Block 2 `01e8d88`: `.page-pattern`, `body` `isolation: isolate`, `Page` `pattern`, Anmeldung `strong`,
  `SwipeToDelete onPage` (Meals, Trainings, Kreatin), Druck/`forced-colors`. `muster-kachel` steht in `dist/sw.js`.
- Block 3 `6618b16`: `TeufelIcon`, `lib/teufelIcons.ts` (Tabelle mit `satisfies`, der Typ folgt aus den Schlüsseln),
  `Row` mit festem 28-px-Platz, Schalter „Teufel-Icons“, „Standard-Icons“ auf `/more`.
- Block 4: CLAUDE.md, dieser Statusblock und die Korrektur des Bands (unten).

Abweichung: Das Band beginnt nicht fest bei `--safe-top + 3.5rem`, sondern unter dem ganzen sticky Kopf. `Page` misst
die Kopfhöhe (`ResizeObserver`, Layout-Effekt) und schreibt sie als `--band-from` an die Ebene; der CSS-Wert bleibt
als Rückfall. Grund: im Screenshot lag auf dem Tagebuch (Kopf mit Wochenleiste, 124 px) die kräftigste Stelle des
Bands unter dem halbdeckenden Kopf, es war kaum zu sehen.

Prüfung: `pnpm lint` (nur Warnungen aus `.git/info/exclude`), `pnpm typecheck`, Vitest `components` und `lib`, E2E
`chromium-iphone` 83 grün. Screenshots (Produktions-Build über die API, Demo-Nutzer) in `/tmp/teufel-shots/`.
Scrollen mit CPU-Drosselung 4× in Chromium (Tagebuch, 240 Frames): Median 16,7 ms mit und ohne Muster, keine
Verschlechterung messbar. Offen: Abnahme am iPhone (Scrollen, Band unter der Wochenleiste).

## Prüfung 2026-12-15

Alle Aussagen der Blöcke 1 bis 4 gegen den Code geprüft und den Plan daraufhin geändert:

- Ort der Ebene: alle angemeldeten Routen rendern `Page`, gescrollt wird das Fenster; die Ebene sitzt im Wurzel-`div`
  von `Page`. Neu: `body` `isolation: isolate`, weil `z-index: -1` sonst unter dem Hintergrund von `body` verschwindet;
  ausdrücklich kein Stapelkontext auf `Page`, sonst rutscht das `DragOverlay` des Tagebuchs unter die Tab-Leiste.
- Band: ein Element mit einer Maske und zwei Hintergründen statt zwei Pseudo-Elementen (Zeichnungen deckungsgleich,
  eine Maskenfläche); Beginn unter der Titelzeile, weil der halbdeckende sticky Kopf die Stelle sonst verdeckt.
  Abweichung vom Mockup, vom Nutzer im Screenshot abzunehmen.
- Falsche Annahme „Kopfzeilen, `PageFooter`, Tab-Leiste bleiben deckend“: sie sind 70 bis 90 % deckend mit Blur;
  bleibt so, steht jetzt im Plan. Neu gefunden: Listen mit `SwipeToDelete contentClassName="bg-background"` wären
  Streifen über dem Muster, daher `onPage`.
- Kamera: `PhotoPage` und `ScanPage` sind `Page`s, kein Vollbild; Prop `pattern` statt „bekommen kein Muster“.
  `FullscreenOverlay` braucht nichts.
- Anmeldung: `main` ist `max-w-sm`, deshalb eine volle Hülle für das Muster.
- svgo ist nicht im Repo, gzip-Größe 50 kB: Verkleinern gestrichen, Abnahme per `sha256sum`.
- Vite: CSS-`url()` wie bei den Schriften; vier Icons unter 4 kB werden Data-URIs, daher die URL in Anführungszeichen.
  Precache (`svg` in `globPatterns`) und CSP (`img-src data:`, `style-src 'unsafe-inline'`) passen, nichts zu ändern.
- `forced-colors`: Icon mit `forced-color-adjust: none` und `CanvasText`, sonst unsichtbar; `@media print` gibt es
  noch nicht, wird neu angelegt.
- `Row` unter „Mehr“: fester 28-px-Platz für beide Varianten; Schalter in den Abschnitt „Darstellung“ (einen
  Abschnitt „Design“ gibt es nicht), Vorbild „Schwebender Knopf“; Schlüssel und Funktionen nach `ft.assistant.button`.
- Lizenz: kein Lizenzprüfer im CI; README-Abschnitte und `docs/logo/README.md` existieren wie genannt (letztere
  englisch). Neu: Hinweis auf der Seite „Über“.
- Tests konkretisiert (keine Icon-Anzahl wegen der Zeile „Assistent“, `jsdom` ohne `mask`).

Offene Risiken: Leistung der seitenhohen Maske auf älteren iPhones (Abnahme am Gerät); Wirkung des Bands unter
Köpfen mit `headerExtra` (Tagebuch, Suche).
