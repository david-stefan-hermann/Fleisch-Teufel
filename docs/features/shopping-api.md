# Shopping lists for other programs

Programs outside the app (Home Assistant, scripts) read the shopping lists and add, tick and delete, each with an
access of its own. These routes cannot rename, move, make groups or show pictures. The same accesses open the MCP server for
Claude, which can also change the text of an entry and move it into a group: [`shopping-mcp.md`](shopping-mcp.md). The lists
themselves: [`shopping.md`](shopping.md).

Paths are relative to `apps/api/src`.

## Accesses

- A person makes one access per program, with a name, and can end each one alone. The token (`ftsl_…`) is in the answer
  that creates it (page "Zugänge", `/shopping/access`; on a computer a card of "Einstellungen") and never again; the server keeps its SHA-256 (`api_tokens`, kind `shopping`).
- `auth/apiToken.ts` serves every kind of token (`TOKEN_KINDS`: steps and shopping). A token opens the routes of its kind
  and nothing else, neither the sync nor the accesses themselves; a session is refused on those routes. Steps keep one
  token per account, which a new one replaces; shopping has up to 20.
- A token survives a password change and goes with the account.

These three take the session of the app, never a token:

| Route                             | Body                  | Answer                                                                                                                                                                                 |
| --------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/shopping/tokens`        |                       | `{ tokens: [{ id, name, createdAt, lastUsedAt }] }` (epoch ms)                                                                                                                         |
| `POST /api/shopping/tokens`       | `{ name, replaces? }` | 201 `{ id, token, name }`; 409 `token_limit` at 20. The access with the id `replaces` ends in the same moment; 404 `not_found` when this account has none with it, and nothing is made |
| `DELETE /api/shopping/tokens/:id` |                       | `{ ok: true }`; 404 when it is not a shopping access of this account                                                                                                                   |

## Routes

Every request carries `Authorization: Bearer <token>`, bodies are JSON. Times are epoch ms.

| Route                                | Body                                   | Answer                                                                  |
| ------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------- |
| `GET /api/shopping/lists`            |                                        | `{ lists: [{ id, name, openCount, doneCount }] }` in the app's order    |
| `POST /api/shopping/lists`           | `{ name, id? }`                        | 201 (200 when the id exists) `{ id, name, created }`                    |
| `GET /api/shopping/lists/:id`        |                                        | the list, see below                                                     |
| `DELETE /api/shopping/lists/:id`     |                                        | `{ ok: true }`; the list goes to the trash of the app                   |
| `POST /api/shopping/lists/:id/items` | `{ items: [{ text, id? }], groupId? }` | 201 (200 when nothing was new) `{ items: [{ id, created }] }`, in order |
| `PUT /api/shopping/items/:id/done`   | `{ done: true }` or `{ done: false }`  | `{ id, done, doneAt }`                                                  |
| `DELETE /api/shopping/items/:id`     |                                        | `{ ok: true }`; for good, with its photo records                        |

```bash
URL=https://app.example.com
TOKEN=ftsl_your-token-here

curl -s "$URL/api/shopping/lists" -H "Authorization: Bearer $TOKEN"
# {"lists":[{"id":"LIST_ID","name":"Wochenende","openCount":2,"doneCount":1}]}

curl -s "$URL/api/shopping/lists/LIST_ID/items" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"items":[{"text":"Milch"},{"id":"my-program-17","text":"Eier"}]}'
# {"items":[{"id":"NEW_ID","created":true},{"id":"my-program-17","created":true}]}

curl -s -X PUT "$URL/api/shopping/items/my-program-17/done" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"done":true}'
# {"id":"my-program-17","done":true,"doneAt":1798000000000}

curl -s "$URL/api/shopping/lists/LIST_ID" -H "Authorization: Bearer $TOKEN"
```

```json
{
  "id": "LIST_ID",
  "name": "Wochenende",
  "openCount": 2,
  "doneCount": 1,
  "items": [{ "id": "ITEM_ID", "text": "Milch", "photoCount": 0 }],
  "groups": [
    { "id": "GROUP_ID", "name": "Obst", "items": [{ "id": "ITEM_ID", "text": "Äpfel", "photoCount": 1 }] }
  ],
  "done": [{ "id": "my-program-17", "text": "Eier", "photoCount": 0, "doneAt": 1798000000000 }]
}
```

- `items` are the open entries without a group. `groups` also holds groups without an open entry, as targets for
  `groupId`. `done` holds every ticked entry, the last ticked first; whether the app shows it in its place or under
  "Erledigt" is not told. Ticking over the API leaves the entry in its place in the app.
- One text is one entry: line breaks in it become spaces, more than 500 characters are refused, not split.
- An id of the program's own (up to 60 characters for an entry, 64 for a list, of `A-Z a-z 0-9 : _ . -`) makes a repeated
  request harmless: a known id changes nothing (`created: false`), and a deleted entry stays deleted.
- Setting the state an entry already has changes nothing.

## Errors

The body is `{ "error": "<code>" }`, some with more fields.

| Status | Code                           | Meaning                                                                                                        |
| ------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| 400    | `invalid_json`, `validation`   | unreadable or out of bounds (`issues` says where); nothing was written                                         |
| 401    | `unauthorized`                 | no, wrong or ended token, or one of another kind                                                               |
| 403    | `forbidden_origin`             | a page of another site sent it (`Origin` header)                                                               |
| 404    | `not_found`, `group_not_found` | unknown, deleted, in a deleted list or of another account: always the same answer                              |
| 409    | `limit_reached`                | 200 lists, or 1000 entries in the list                                                                         |
| 413    | `too_large`                    | more than 512 KB                                                                                               |
| 429    | `too_many_requests`            | over 600 requests an hour with this token, or 20 wrong tokens in 15 minutes from this address (`retryAfterMs`) |

## Rules for changes

- `routes/shopping.ts` only turns requests into calls of `shopping/service.ts` and its `ShoppingError` into a status. The service
  is also behind the MCP server; what a list shows and where a new entry goes comes from
  `packages/shared/src/shopping.ts`, as in the app. Token, allowance and body size: `shopping/access.ts`, one for both.
- Writes go through `serverWrite` (`sync/serverWrite.ts`): one transaction under the sync lock, everything or nothing, a
  version that beats the stored one, unchanged records not written. The devices get them with their next pull (when the
  app comes to the front, else every 5 minutes).
- Neither tokens nor texts reach the log. The routes have their own `onError`, because the message of a failed query holds
  its parameters.
- Sorting with the AI is no part of this API; it takes a session ([`ai-analysis.md`](ai-analysis.md)).
