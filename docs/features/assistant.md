# The AI assistant

The assistant is a floating button on every signed-in page: a tap records speech, a long press opens a keyboard.
What the person says ("zwei Eier zum Frühstück", "das Brot war Vollkorn") goes to the server, where Claude turns it
into operations on the diary; the device applies them in one transaction and shows a toast with undo (also on the shopping pages: it is its answer). The server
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
  the scaled size, each size at least one device pixel per drawn pixel larger than the one below, so the three differ on
  every screen, `pixelBox`); the gap to the screen edge counts from the visible figure (`skinOverhang`).
- The button never moves by itself (no bob); only state rings and glows animate.
- Tap records (`recorder.ts`: MediaRecorder webm/opus or mp4, 32 kbit/s, `MAX_RECORD_MS` 2 min, the last 10 s count
  down); a second tap sends. A long press (450 ms) offers the keyboard. During a recording: keyboard
  (`/api/assistant/transcribe`, same `requestId`) and X.
- Dragging snaps to the left or right edge of the page (`useSpot` keeps the wanted spot, see below). The button stays above the tab bar,
  `[data-page-footer]`, toasts and the home indicator, and keeps areas marked `[data-ai-avoid]` free (the camera
  picture of `BarcodeScanner`, its fallback, "Eingeben"/"Suchen", the note "KI-Analyse auf dem Server
  ausgeschaltet"). `placeButton` (`place.ts`) takes the free spot of its edge nearest to the wanted one. It never changes
  the edge by itself. The open button measures again when the page scrolls, also the box of a `Page followKeyboard`.
- Where it stands (`spot.ts`): a phone keeps edge and pixels from the top (`ft.assistant.pos`). A computer, at any window
  width, keeps edge and share of the usable height (0 to 1: windows differ in height) per account (`useStored`
  `assistant.place`), and the choice to put it aside in `assistant.aside`; the value may change from outside at any time.
- Beside the navigation of the desktop variant the left edge is the page's, not the window's (`--nav-w`, followed when the
  navigation folds): button, tab, small buttons, bubble and text layer never cover an entry. Put aside there by a swipe
  towards that edge or by carrying it over it.
- Text mode is a dark layer; the button becomes "Senden".
- The button is the one exception to the page lint rules (`AssistantButton.tsx`, see the design system, "Enforced").

### Put aside (`aside.ts`)

- At rest the button can be a narrow tab at its edge (`AssistantTab`), about 16 by 63 px to see, at the height of the button and in
  the same shape for every figure: a card with the microphone like the small sign of a figure, red for the round button. Waiting
  utterances show as their number in place of the microphone. A swipe towards the edge, or carrying it over an edge, puts it aside (`isDroppedAside`); a tap or a pull brings it out, along
  the edge it moves. For screen readers and keys: "Assistent einklappen" / "Assistent ausklappen".
- The person's choice (`ft.assistant.aside`, on a computer `assistant.aside`) holds on every page. The page of one shopping list puts it aside by itself, so
  does a page without a free spot (the camera on a short screen). Opened there it stays open for this visit, and
  neither changes the choice for the other pages: leaving brings back what was there before.
- While an utterance runs, a question or a reply is open or the keyboard is offered, it is always the whole button. So it is
  never lost: it hides only under a dialog, while the entry field of a list is typed into, and with "Schwebender Knopf" off.
- The tab stands still while the page scrolls, grows or shrinks: it does not measure on a scroll, has no transition, and only
  the bars at the bottom limit its height (toasts and `[data-ai-avoid]` areas end before it). Whether a page has room for the
  button is judged by its layout, not by how far it is scrolled.
- The tab takes a finger on 18 by 104 px (`TAB_HIT`; narrower than the 44 px of the design system, on purpose), always the same:
  beside it the page keeps its taps and scrolls. Of the 44 px of a circle in a shopping list it takes 10. Never give it an area
  that depends on what lies below. It ends before the head and the bars at the bottom.
- A finger that moves mostly up or down on the tab scrolls the page (`pageScroll.ts`: it follows the finger and glides on after a
  flick, without the bounce of iOS at the ends), mostly sideways it pulls the tab, which grows with it. The page is scrolled by
  code because the touch stays the assistant's: given to the system, a pull on the left tab would go back a page. The height is
  changed with the whole button.
- A finger that begins on the button, open or put aside, belongs to it alone: `ownTouch` prevents the `touchstart`, so iOS
  neither scrolls nor goes back nor sends a click to what lies there once the button has left (it still counts a finger that
  moved 37 px as a tap, seen on iOS 26.2). While the page glides a touch cannot be prevented, then its click is dropped. The small
  buttons, the bubble and the text layer do not scroll the page either (`touch-action: none`).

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
  `db/undo.ts`): one step per operation with every record it wrote (`trackChange`), taken back by `undoChange`. An operation
  whose records changed since stays and the toast says "Eintrag inzwischen neu geändert"; the others go back. When nothing
  could go back, the turn does not count as undone. The result text names a day that is not today (`dayLabel`).
- `open_camera`: its hint is only what this utterance says about the food (empty otherwise, never from earlier ones).
  `openCamera` puts the heard hint into `sessionStorage` (`hint.ts`) and `PreviewStep` starts with it. `replaces` (tool
  `replaceEntryIds`: photos that correct an entry already logged) travels the same way onto `AiQueueItem.replaces`,
  and `logReview` deletes those entries in the transaction that logs the analysis (never earlier).

## Server

- `routes/assistant.ts`: `/turn` takes multipart audio or text, the device context and `requestId`; idempotent via
  `assistant_turns`.
- `assistant/claude.ts`: a manual tool loop (default model `ASSISTANT_MODEL`, a Haiku model), at most 8 rounds.
- `assistant/host.ts`: read tools `search_foods` (with portions and "zuletzt"), `search_trainings`, `get_day`. Saved
  trainings and meals are searched and shown with the current names of own sports and foods (and the food's current
  values), as the app does (`packages/shared/src/currentCopies.ts`); diary entries in `get_day` keep what was logged. Write
  tools are only checked and returned as `AssistantOp`s; entry ids go out as short aliases `e1`, trainings `x1`.
  - A swap of foods is `replace_entry` (op `replaceEntry`: the entry keeps day, meal, group and position, and the old
    amount unless a new one is said; never log beside the old one). `delete_trainings` fixes a training.
  - Shopping lists: `add_to_shopping_list` (op `addShopping`), `tick_shopping_entries` (op `tickShopping`, entries `s1`) and
    the read tool `read_shopping_list`, see below.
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

## Shopping lists

"Setz Milch und Eier auf die Liste", "Milch kaufen", "die Milch ist leer", "Schrauben auf die Baumarktliste", "Tomaten zu
Gemüse", "Milch habe ich gekauft" (a tick), "Was steht noch auf der Liste?".

- To buy or run out goes on a list; eaten, drunk or a food named alone goes into the diary, on the page of a list too. The
  page never decides that, so the model is not told about it. Rules in `ASSISTANT_SYSTEM` ("Shopping lists").
- The target: the list named, else the one on screen when it was said (`AssistantTurn.shownListId`, also a new one without a
  record), else the one used last (`readShoppingByUse`: the newest change in it, deleting what was bought too), else a new one. `shoppingTarget` settles
  it again on the device, so what was said is not lost when the list is gone meanwhile. A named list that does not exist is
  made only when a new one is wanted or there is none at all; an unknown group makes none: the tool names those there are.
- The device sends its lists as `context.shopping` (`shoppingOf`; at most `MAX_CONTEXT_SHOPPING`): the sync can lag. The model
  does not get them with the utterance, only from `read_shopping_list` (open entries of one list, names of the others), and
  the server does not store them with the turn. What was added or ticked is in the turn's operations like everything else.
- Names and texts go to the model as quoted JSON strings, and the prompt calls them data.
- A context without `shopping` is an older app: the tools answer with an error and write no operation.
- What stands ticked on the list is opened again and what was in a group before goes back into it, as when typed
  ([`shopping.md`](shopping.md)); The answer names a group only when all are in it.
- An entry that stands open on the list already (the comparison of the entry field, `shoppingTextKey`, against the open entries
  the device sent) is not added: the tool says so and the model tells the person; the other entries of the request are added.
  An explicit wish ("noch eine Milch dazu") passes `again: true` and adds it. Beyond `MAX_CONTEXT_SHOPPING.entries` open entries
  the server cannot see a twin.
- Nothing is deleted or changed by voice.
- Undo: the toast and the history as always, and "Rückgängig" in the ⋯ of the list (`rememberShopping`).
  There only what is on the list goes back, not what the same utterance wrote into the diary. A list made for the
  entries stays, as on its page. "Wiederholen" on the list makes a turn that did nothing else count again, also one taken
  back by its toast.
- The tools and rules are part of the cached prefix, the same for everyone: about 650 tokens (Haiku 5.5: 0.000007 $ per
  request from the cache, 0.00008 $ when it is written).

## History and figures

- History: `/settings/assistant` (device turns first; other devices read only from `GET /api/assistant/turns`;
  playback while the audio is kept, `ASSISTANT_AUDIO_DAYS` 7, `cleanupAssistantAudio`; a recording that cannot be fetched
  or played says so in a toast).
- "Verwerfen" of a waiting or failed turn acts at once with `notify.undo`. The recording leaves the database; until the toast
  is gone its undo holds the turn (`discardTurn` returns it, `restoreTurn` brings it back with its key, a waiting one is
  sent as late). The server gets the outcome `discarded` only when the toast leaves without "Rückgängig".
- Figures: Mehr → Aussehen → "Assistent" (`ft.assistant.button`, `ft.assistant.skin`): Standard (icon in a circle,
  `--ai-*` tokens), Teufelchen (own pixel art, built in, `skins/builtin.ts`), and uploaded packs.
- Packs: a zip with `skin.json` (`SkinManifest`), checked on the device in `skins/pack.ts`, stored in the account
  (`assistant_skins`), copies in Dexie `assistantSkins`. The appearance page loads every pack the device has no copy
  of when it opens, one after the other; `loadSkin` shares a running download with a tap. `useSkinUrls` shares the
  object URLs of a figure and frees them `SKIN_URL_GRACE_MS` after its last user.
- `tools/skin-pack/build.mjs` builds packs. Elfenmagierin and Dämonin are packs (manifests in
  `tools/skin-pack/packs`, output in the git-ignored `skins/`), never part of the app.
