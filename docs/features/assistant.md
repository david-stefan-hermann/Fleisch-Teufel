# The AI assistant

The assistant is a floating button on every signed-in page: a tap records speech, a long press opens a keyboard.
What the person says ("zwei Eier zum Frühstück", "das Brot war Vollkorn") goes to the server, where Claude turns it
into operations on the diary; the device applies them in one transaction and shows a toast with undo. The server
never writes synced tables itself.

Paths are relative to `apps/web/src` unless they start with `apps/` or `docs/`. Plan:
[`../plans/2026-11-ki-assistent.md`](../plans/2026-11-ki-assistent.md), mockup
[`../plans/2026-11-ki-assistent-mockup.html`](../plans/2026-11-ki-assistent-mockup.html) (v7). Read the Claude API
documentation (for Claude Code: the `claude-api` skill) before changing `apps/api/src/assistant`.

## The button

- One controller per session (`AssistantProvider` around `AddSheetProvider` in `AuthedLayout`, `useAssistant()`).
- A floating button on every signed-in page (`features/assistant`, `z-[45]`), hidden while a `[role=dialog]` is open and while the entry field of a list (`EntryComposer`) has the focus
  unless busy, not on `/onboarding`, only with `ServerInfo.assistantEnabled`; recordings only with `voiceEnabled`.
- The same button always stands above the tiles of the add sheet (`SheetAssistantButton`: a tap records, a long press
  types; both close the sheet).
- "Schwebender Knopf" off (`ft.assistant.button`) hides the floating button except while an utterance runs.
- Size Klein / Mittel / Groß (`ft.assistant.size`, `ASSISTANT_SCALE` 1 / 1,5 / 2, CSS `scale`, pixel art computed for
  the scaled size); the gap to the screen edge counts from the visible figure (`skinOverhang`).
- The button never moves by itself (no bob); only state rings and glows animate.
- Tap records (`recorder.ts`: MediaRecorder webm/opus or mp4, 32 kbit/s, `MAX_RECORD_MS` 2 min, the last 10 s count
  down); a second tap sends. A long press (450 ms) offers the keyboard. During a recording: keyboard
  (`/api/assistant/transcribe`, same `requestId`) and X.
- Dragging snaps to an edge (`ft.assistant.pos`, the wanted spot). The button stays above the tab bar,
  `[data-page-footer]`, toasts and the home indicator, and keeps areas marked `[data-ai-avoid]` free (the camera
  picture of `BarcodeScanner`, its fallback, "Eingeben"/"Suchen", the note "KI-Analyse auf dem Server
  ausgeschaltet", the pencils and circles of a shopping list). `placeButton` (`place.ts`) takes the free spot nearest to the wanted one. With none
  at the wanted edge the button stands at the other one (a full list leaves none on the right) and returns by itself where
  there is room; the saved spot stays. Only with none at either edge (the camera) it is hidden at rest and keeps its old
  place while an utterance runs. It cannot be swiped away: only "Schwebender Knopf" switches it off. It measures again when the page scrolls, also the box of a
  `Page followKeyboard`.
- Text mode is a dark layer; the button becomes "Senden".
- The button is the one exception to the page lint rules (`AssistantButton.tsx`, see the design system, "Enforced").

## Behaviour on the device

- Pure reducer `machine.ts` (tested) driven by `AssistantController` (`controller.ts`); React reads it with
  `useSyncExternalStore`.
- Turns live in Dexie `assistantTurns` (v6) and go through a serial queue (`queue.ts`, started in `session.tsx`).
  `contextFor` sends as `recent` (with `date` and `at`) and `previousTarget` only utterances of the
  `RECENT_UTTERANCE_MS` (3 hours) before the turn's own `createdAt`.
- Offline, turns wait (count on the button) and come back "late" (no open microphone; "Fotos jetzt aufnehmen?"
  instead of opening the camera). A timeout is never repeated by itself.
- The result is a toast with "Rückgängig". A question is a bubble (2 to 4 options; after speech the microphone is open
  for `LISTEN_MS`, 3 s). A reply without operations shows in the bubble. Nothing done: toast "Nicht verstanden".
- `execute.ts` `applyOps` applies the operations in one Dexie transaction, nutrients only from the searched foods; an
  estimate becomes a quick entry "… (N g, geschätzt)". Undo steps are serializable on the turn (`UndoStep`,
  `db/undo.ts`). The result text names a day that is not today (`dayLabel`).
- `open_camera`: its hint is only what this utterance says about the food (empty otherwise, never from earlier ones).
  `openCamera` puts the heard hint into `sessionStorage` (`hint.ts`) and `PreviewStep` starts with it. `replaces` (tool
  `replaceEntryIds`: photos that correct an entry already logged) travels the same way onto `AiQueueItem.replaces`,
  and `logReview` deletes those entries in the transaction that logs the analysis (never earlier).

## Server

- `routes/assistant.ts`: `/turn` takes multipart audio or text, the device context and `requestId`; idempotent via
  `assistant_turns`.
- `assistant/claude.ts`: a manual tool loop (default model `ASSISTANT_MODEL`, a Haiku model), at most 8 rounds.
- `assistant/host.ts`: read tools `search_foods` (with portions and "zuletzt"), `search_trainings`, `get_day`. Write
  tools are only checked and returned as `AssistantOp`s; entry ids go out as short aliases `e1`, trainings `x1`.
  - A swap of foods is `replace_entry` (op `replaceEntry`: the entry keeps day, meal, group and position, and the old
    amount unless a new one is said; never log beside the old one). `delete_trainings` fixes a training.
  - Meals: the device sends `days[].meals` of today, yesterday and an older shown day. The tools' `meal` is a free
    string, a short id `m1` or a name; a name the day lacks starts a new meal with it. Ops carry `diaryMealId` and
    `mealName` next to the index, which `execute.ts` resolves before its transaction (id, name, index, then
    `logTargetFor`). A context without `meals` from an older app keeps the four names and the index.
- Prompt `assistant/prompt.ts`: no clock rule (`meal: null`, and the device picks with `logTargetFor`). A turn that did
  nothing has no reply; `replyOf` also drops "Ich habe nichts eingetragen, weil ...".
- Transcription `assistant/transcribe.ts` (OpenAI, priced per audio minute in `ai/pricing.ts`).
- Budget, rate limit and error mapping are shared with the photo analysis (`ai/admit.ts`, `aiGate(deps)`).

## Which day an utterance means

- The device sends `today` (the app's day; the server falls back to the date of `now` for an older app) and `days`:
  today, yesterday and, when it lies further back, the shown day (`shownDate < yesterday`; at most 3), each with
  `closed` (`completedAt` of the day note).
- `utterancePrompt` says "Now" (the real clock), "Today" (the app's day), "The diary shows <Wochentag> <date>, an
  earlier day[, closed]" and "Diary of the shown day".
- Rules in `ASSISTANT_SYSTEM` ("The day"): a named day and "heute" (always Today) first, then the day of the utterance
  before for a follow-up, then an earlier shown day for "hier" or no day, else Today.
- A closed shown day is asked about first with `ask` ("Der <Wochentag> ist abgeschlossen. Trotzdem dort
  eintragen?", "Ja"/"Nein"; "Nein" replies "Nicht eingetragen."), never when the day is named or for a follow-up.
- The date checks of `host.ts` count from `ctx.today`; `get_day` answers "in the prompt" for every sent day.

## History and figures

- History: `/settings/assistant` (device turns first; other devices read only from `GET /api/assistant/turns`;
  playback while the audio is kept, `ASSISTANT_AUDIO_DAYS` 7, `cleanupAssistantAudio`).
- Figures: Mehr → Aussehen → "Assistent" (`ft.assistant.button`, `ft.assistant.skin`): Standard (icon in a circle,
  `--ai-*` tokens), Teufelchen (own pixel art, built in, `skins/builtin.ts`), and uploaded packs.
- Packs: a zip with `skin.json` (`SkinManifest`), checked on the device in `skins/pack.ts`, stored in the account
  (`assistant_skins`), copies in Dexie `assistantSkins`. The appearance page loads every pack the device has no copy
  of when it opens, one after the other; `loadSkin` shares a running download with a tap. `useSkinUrls` shares the
  object URLs of a figure and frees them `SKIN_URL_GRACE_MS` after its last user.
- `tools/skin-pack/build.mjs` builds packs. Elfenmagierin and Dämonin are packs (manifests in
  `tools/skin-pack/packs`, output in the git-ignored `skins/`), never part of the app.
