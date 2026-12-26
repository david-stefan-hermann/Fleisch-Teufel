# Shopping lists in Home Assistant

A custom integration shows every shopping list as a to-do list (`todo` entity), so the dashboard card, automations
and voice commands ("setze Milch auf die Einkaufsliste") work with it. It uses the access routes of
[`shopping-api.md`](shopping-api.md); the server is unchanged. The lists themselves: [`shopping.md`](shopping.md).

Code: `tools/home-assistant/custom_components/fleisch_teufel/`. Tested with Home Assistant 2026.2.3 (Python 3.13) and 2026.12.2 (Python 3.14); 2026.2 is the minimum. From 2026.12 the device lookup uses `async_get_device_by_identifier` (`async_get_device` is deprecated and removed in 2027.8).

## Install

1. In the app: "Mehr", "Einkaufslisten", ⋯, "Zugänge": make an access named "Home Assistant" and copy its token
   (`ftsl_…`, shown once).
2. Copy the folder `custom_components/fleisch_teufel` into `<config>/custom_components/` of Home Assistant and restart it.
3. Settings, Devices & services, Add integration, "Fleisch-Teufel Shopping Lists": enter the address
   (`https://app.example.com` or `http://<lan-address>:30300`) and the token. Both are checked at once.

Home Assistant must reach the server. One entry per server address.

## Behaviour

- One entity and one device per list, named like the list. Lists made, renamed or deleted in the app appear, change
  or go on the next poll.
- Add, rename, tick, untick and delete entries. The text is exactly the text: nothing is split into amount and name.
  Line breaks become spaces, more than 500 characters are refused.
- Renaming goes through the MCP route (`change_shopping_entry`), because the plain routes cannot rename. It sends the
  old text too, so an entry changed in the app meanwhile is refused with a message, never overwritten.
- Groups of the app have no counterpart. The entries show in one flat list (open ones in the app's order, then ticked
  ones); nothing is ever rebuilt, so group, place and photos stay when an entry is ticked or renamed. New entries go to
  the end without a group. Ordering is not offered (the API cannot move entries).
- Polling: one request for the lists plus one per list, at most 240 requests an hour of the 600 the server allows
  (60 s up to 10 min, by the number of lists). A change made in Home Assistant reads only its own list again. On
  "too many requests" the interval grows by the time the server names.
- Server not reachable: the entities are unavailable and the integration retries. Diagnostics hold counts only; neither
  token, address, names nor texts reach them or the log.

## Renew

When the access was ended in the app (or the token is wrong), Home Assistant shows a repair "Fleisch-Teufel needs
attention": make a new access in the app, enter its token there. The entities come back with their history. A new
address or token can also be set with "Reconfigure" on the entry.

## Remove

Delete the entry under Devices & services (the lists in the app stay untouched), delete the folder from
`custom_components`, and end the access in the app ("Zugänge").

## Tests

```bash
uv venv --python 3.13 ~/ha-test
uv pip install --python ~/ha-test/bin/python -r tools/home-assistant/requirements-test.txt
cd tools/home-assistant && ~/ha-test/bin/python -m pytest
```

The tests start the repo's API (`pnpm --filter @ft/api dev`) with a throwaway database on free ports and play the app
through it; they need `pnpm install` once. They are not part of `pnpm test`; a CI job would need Python and the
Home Assistant packages (about 300 MB) next to the Node setup.
