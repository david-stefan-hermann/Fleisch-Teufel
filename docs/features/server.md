# Server: limits, housekeeping, push reminder

The API server (Hono on Node, PostgreSQL) does more than sync: it rate-limits logins, cleans up old photos and
cached products, imports the Open Food Facts catalog, and sends a daily reminder by Web Push.

Paths are relative to `apps/api/src` unless they start with `apps/web/`. AI limits and budgets are in
[`ai-analysis.md`](ai-analysis.md), the steps import in [`steps.md`](steps.md).

## Limits

- `clientIp` takes the last `X-Forwarded-For` hop (one trusted proxy).
- Logins: 10 failures per 15 min lock the IP and the account from that IP (429). Failures from anywhere only slow the
  account down (`LOGIN_SLOWDOWN_MS`); the right password never gets 429 from elsewhere.
- Password change and account deletion share the limiter per user id.
- Tokens for programs (steps import, shopping lists): 20 wrong ones in 15 min lock the IP for that kind; 60 imports
  or 600 shopping requests per token and hour, routes and MCP server together ([`shopping-api.md`](shopping-api.md)).
- Glucose receiver (`/api/v1`, [`bolus.md`](bolus.md)): 20 wrong secrets in 15 min lock the IP; 1 000 entries and 512 KB per
  upload. No limit on requests: the program asks often, and a refused upload would be a gap.
- Refused sync records and failed logins are logged as `warn` (ids, no contents).

## Housekeeping (`maintenance.ts`, at start and daily)

- Never deletes glucose readings: they stay until the person or the deletion of the account removes them
  ([`bolus.md`](bolus.md)).
- Deletes photos older than 30 days that no meal, saved training, food entry or training entry (tombstones included) references, expired
  sessions, and cached OFF products fetched more than 90 days ago that no entry, meal, own portion, own barcode, AI
  choice or live pin (`pins`, kind `food`) refers to (`catalog.dropOff`).
- Runs the weekly OFF catalog import ([`food-search.md`](food-search.md)).
- Sessions slide up to 400 days but end 2 years after creation.
- After a restart of the database the pool connects again by itself, at the latest 2 seconds after the database answers
  (`backoff` in `db/client.ts`; the driver would wait up to 20). Until then requests fail with 500 and `/health` with 503.
- `/health` says only `{ ok }`; version and catalog size are under `/api/info`.

## Reminder (Mehr → Erinnerung)

- Web app: `apps/web/src/features/more/ReminderPage.tsx`, `apps/web/src/lib/reminder.ts`. One notification a day at a
  chosen local time. The time is saved when the field loses focus, at once when it has none (Android's dialog), and
  when leaving; no "Übernehmen". Switch
  and time settle one step at a time towards the last choice; a failed step shows the stored state again.
- Every step has a toast with "Rückgängig" ("Erinnerung von 20:00 auf 07:30 Uhr geändert", "Erinnerung täglich um 20:00
  Uhr", "Erinnerung aus"). It goes the way of a choice on the page (`takeBack`), so switch, time, browser subscription and
  server stay in step, also after the page was left; a newer choice stays. A page opened again reads only when the
  steps still running are over.
- Sent only when nothing is logged that day (the app's day of the account, `appDay` with
  `userSettings.dayStartHour`; `lastSentOn` stays the calendar date).
- Per device (`push_subscriptions`, server only); `push.ts` sends every minute.
- Needs `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` on the server (`pnpm --filter @ft/api push:keys`). On iOS only as an
  installed app.
- Signing out removes the device's subscription. `apps/web/src/sw.ts` shows the notification and opens the diary on
  tap, by an address of its own (`/?reminder=1`): the one the app starts at may lead back into an open shopping list
  ([`shopping.md`](shopping.md)).
- Endpoints only of known push services (`knownPushEndpoint`, else 400 `push_endpoint`). 404/410 drop a subscription
  at once; other errors retry each minute and drop it after a week without success (`failingSince`).
