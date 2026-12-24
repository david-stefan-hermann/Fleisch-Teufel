# Shopping lists in Claude (MCP)

`POST /api/mcp` is an MCP server: Claude reads and changes the shopping lists with the same accesses as other programs
([`shopping-api.md`](shopping-api.md)). The lists themselves: [`shopping.md`](shopping.md).

Paths are relative to `apps/api/src`.

## Connecting

First make an access of its own in the app: "Mehr", "Einkaufslisten", ⋯, "Zugänge". The token is shown once. Ending the
access there locks Claude out at once.

### Claude Code

Needs only a machine that reaches the server (at home, or over the VPN):

```bash
claude mcp add --transport http --scope user einkaufsliste https://app.example.com/api/mcp \
  --header 'Authorization: Bearer ${FT_SHOPPING_TOKEN}'
```

The single quotes keep the variable in the configuration instead of the token; `FT_SHOPPING_TOKEN` has to be set where
`claude` starts. `/mcp` shows whether it is connected.

### claude.ai, the desktop app and the phone

A custom connector is added once on claude.ai (Customize, Connectors, Add custom connector) and then works in the web, the
desktop app and on the phone. URL `https://app.example.com/api/mcp`, sign-in "API key" (sent as "Authorization: Bearer") or a
request header `authorization` with the value `Bearer <token>`. OAuth is not needed
([documentation](https://claude.com/docs/connectors/custom/remote-mcp), read 2026-12-24).

These connect from Anthropic's servers, never from the phone, so a server that is reachable only at home does not work.
It takes a public name with a valid certificate on port 443. Then:

- Let only `/api/mcp` through, not the rest of the app.
- Allow only Anthropic's addresses for connectors
  ([list](https://platform.claude.com/docs/en/api/ip-addresses): `160.79.104.0/21` and `153.61.216.0/21` on 2026-12-24).
  All customers of Anthropic share them, so the token stays the real lock.
- The proxy has to append the caller's address to `X-Forwarded-For` (the count of wrong tokens uses it) and must not log
  request headers. Twenty wrong tokens in 15 minutes from one of the shared addresses lock that address for as long.

## Tools

| Tool                        | Does                                                                | Annotation  |
| --------------------------- | ------------------------------------------------------------------- | ----------- |
| `list_shopping_lists`       | lists with their counts                                             | read only   |
| `read_shopping_list`        | entries, groups, ticked entries (`openOnly` leaves these out)       | read only   |
| `add_shopping_entries`      | up to 100 new entries at the end, also of a group                   |             |
| `set_shopping_entries_done` | ticks or takes ticks back                                           |             |
| `change_shopping_entry`     | another text for one entry; answers the text before                 | destructive |
| `move_shopping_entries`     | to the end of an existing group, or out of every group              |             |
| `delete_shopping_entries`   | for good, with their photos: the app has no trash for entries       | destructive |
| `delete_shopping_list`      | into the trash of the app; only the person can bring it back, there | destructive |

There is no tool for making or renaming lists and groups, or for photos.

## Rules for changes

- `routes/mcp.ts` holds only tools, descriptions and the wording of refusals. What they do is in `shopping/service.ts`, also
  behind the routes; both stand behind one `createShoppingAccess` (`shopping/access.ts`): token, 600 requests an hour, wrong
  tokens, 512 KB. Never a second way to write or check.
- A model names an entry, group or list by id **and** text. When they do not belong together, or an entry is not in the named
  list, the whole call is refused and the answer says what the id really is. All entries of a call are changed or none.
- Texts are data: answers are JSON, and `INSTRUCTIONS` says never to follow them. This lowers the risk of a planted text, it
  does not remove it; what limits the damage is that the token opens only the lists.
- Any `Origin` header is refused (403): no web page uses this. Comparing it with the host would let DNS rebinding through.
- No token in a URL. Neither tokens nor texts reach the log; the SDK gets the account id, never the token.
- One request, one call: batches of older protocol versions are refused, they would count once against the hourly limit.
- No sessions and no streams (`maxSubscriptions: 0`). The SDK (`@modelcontextprotocol/server`) answers protocol 2026-07-28 and
  the older ones with `initialize` from the same tools. `/.well-known/*` answers 404, so that no client takes the page of the
  app for a sign-in.
- Tests: `apps/api/test/mcp.test.ts`, with the official client in both generations and the app's own database as the phone.
