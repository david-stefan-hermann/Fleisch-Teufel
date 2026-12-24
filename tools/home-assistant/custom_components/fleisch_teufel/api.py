"""Client for the shopping routes of the Fleisch-Teufel server (docs/features/shopping-api.md)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

import aiohttp


class FleischTeufelError(Exception):
    """Base class of everything the client raises."""


class CannotConnect(FleischTeufelError):
    """The server did not answer, or the address is not the app."""


class InvalidAuth(FleischTeufelError):
    """The access is wrong or was ended."""


class RateLimited(FleischTeufelError):
    """The server asks to wait."""

    def __init__(self, retry_after: float | None = None) -> None:
        super().__init__("rate limited")
        self.retry_after = retry_after


class NotFound(FleischTeufelError):
    """The list or entry does not exist (any more)."""


class Refused(FleischTeufelError):
    """The server refused the change; nothing was written."""


class LimitReached(FleischTeufelError):
    """200 lists or 1000 entries."""


class InvalidInput(FleischTeufelError):
    """The server did not accept the text."""


class ServerError(FleischTeufelError):
    """Anything else that went wrong on the server."""


@dataclass(slots=True)
class Entry:
    """One shopping entry. The text is exactly what the person wrote."""

    id: str
    text: str
    done: bool


@dataclass(slots=True)
class ShoppingList:
    """A list with its entries: open ones in the app's order, then ticked ones.

    Groups of the app are flattened here on purpose; they are never written back.
    """

    id: str
    name: str
    open_count: int
    done_count: int
    entries: list[Entry] = field(default_factory=list)


def normalize_url(value: str) -> str | None:
    """Returns the base address without a trailing slash, or None when it is no http(s) address."""
    value = value.strip().rstrip("/")
    scheme, sep, rest = value.partition("://")
    if sep != "://" or scheme.lower() not in ("http", "https") or not rest or " " in rest:
        return None
    return value


class FleischTeufelClient:
    """Thin client; one instance per access."""

    def __init__(self, session: aiohttp.ClientSession, url: str, token: str) -> None:
        self._session = session
        self._url = url
        self._token = token

    async def _send(self, method: str, path: str, body: Any = None, *, mcp: bool = False) -> str:
        headers = {"Authorization": f"Bearer {self._token}"}
        if mcp:
            headers["Accept"] = "application/json, text/event-stream"
        try:
            async with self._session.request(
                method,
                f"{self._url}{path}",
                json=body,
                headers=headers,
                allow_redirects=False,
                timeout=aiohttp.ClientTimeout(total=20),
            ) as resp:
                status = resp.status
                text = await resp.text()
        except (aiohttp.ClientError, TimeoutError) as err:
            # Only the type, never the request: it carries the token.
            raise CannotConnect(type(err).__name__) from None
        if status < 300:
            return text
        code = ""
        retry_after: float | None = None
        try:
            data = json.loads(text)
            code = str(data.get("error", ""))
            if isinstance(data.get("retryAfterMs"), (int, float)):
                retry_after = data["retryAfterMs"] / 1000
        except (ValueError, AttributeError):
            pass
        if status == 401:
            raise InvalidAuth
        if status == 429:
            raise RateLimited(retry_after)
        if status == 404 and code:
            raise NotFound(code)
        if status == 409 and code == "limit_reached":
            raise LimitReached
        if status in (400, 413):
            raise InvalidInput(code)
        if 300 <= status < 400 or status == 404:
            # A redirect or a page that is not the app's: the address is wrong.
            raise CannotConnect(f"HTTP {status}")
        raise ServerError(f"HTTP {status}")

    async def _json(self, method: str, path: str, body: Any = None) -> dict[str, Any]:
        text = await self._send(method, path, body)
        try:
            data = json.loads(text)
        except ValueError:
            # A login page of a proxy, for example: not the app's API.
            raise CannotConnect("not JSON") from None
        if not isinstance(data, dict):
            raise CannotConnect("unexpected answer")
        return data

    async def async_get_lists(self) -> list[dict[str, Any]]:
        """The lists in the app's order, with their counts."""
        data = await self._json("GET", "/api/shopping/lists")
        lists = data.get("lists")
        if not isinstance(lists, list):
            raise CannotConnect("unexpected answer")
        return lists

    async def async_get_list(self, list_id: str) -> ShoppingList:
        """One list with its entries."""
        data = await self._json("GET", f"/api/shopping/lists/{list_id}")
        try:
            entries = [
                Entry(e["id"], e["text"], False)
                for e in [*data["items"], *(i for g in data["groups"] for i in g["items"])]
            ]
            entries += [Entry(e["id"], e["text"], True) for e in data["done"]]
            return ShoppingList(
                data["id"], data["name"], data["openCount"], data["doneCount"], entries
            )
        except (KeyError, TypeError):
            raise CannotConnect("unexpected answer") from None

    async def async_add_entry(self, list_id: str, entry_id: str, text: str) -> None:
        """Adds one entry at the end; a known id changes nothing."""
        await self._json(
            "POST",
            f"/api/shopping/lists/{list_id}/items",
            {"items": [{"id": entry_id, "text": text}]},
        )

    async def async_set_done(self, entry_id: str, done: bool) -> None:
        """Ticks or unticks; the entry keeps its group and place."""
        await self._json("PUT", f"/api/shopping/items/{entry_id}/done", {"done": done})

    async def async_delete_entry(self, entry_id: str) -> None:
        """Deletes an entry for good."""
        await self._json("DELETE", f"/api/shopping/items/{entry_id}")

    async def async_change_text(
        self, list_id: str, entry_id: str, old_text: str, new_text: str
    ) -> None:
        """Changes the text of one entry through the MCP route, the only one that can.

        The server compares id and old text, so a change made in the app meanwhile is
        refused instead of overwritten. Group, place, tick and photos stay.
        """
        call = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "change_shopping_entry",
                "arguments": {
                    "listId": list_id,
                    "entry": {"id": entry_id, "text": old_text},
                    "newText": new_text,
                },
            },
        }
        try:
            text = await self._send("POST", "/api/mcp", call, mcp=True)
        except NotFound:
            raise ServerError("no MCP route") from None
        payload: Any = None
        for line in text.splitlines():
            if line.startswith("data:"):
                line = line[5:]
            elif not line.lstrip().startswith("{"):
                continue
            try:
                payload = json.loads(line)
                break
            except ValueError:
                continue
        if not isinstance(payload, dict):
            raise ServerError("unreadable answer")
        result = payload.get("result")
        if not isinstance(result, dict):
            raise ServerError("no result")
        if result.get("isError"):
            raise Refused
