"""Fleisch-Teufel over its API, read only: login, the sync pull from cursor 0, logout. Never pushes."""

from __future__ import annotations

import json
import urllib.request
from http.cookiejar import CookieJar

TABLES = {"diaryMeals", "foodEntries", "exerciseEntries", "settings"}


def pull(url: str, email: str, password: str) -> dict[str, list[dict]]:
    """The account's live records of the tables above. Starts at since=0 and only follows the server's
    cursor: a cursor above the server's sequence would rotate the sync epoch for every device."""
    jar = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    base = url.rstrip("/")

    def call(method: str, path: str, body: dict | None = None) -> dict:
        req = urllib.request.Request(
            base + path,
            method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"content-type": "application/json"} if body is not None else {},
        )
        with opener.open(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}

    call("POST", "/api/auth/login", {"email": email, "password": password})
    out: dict[str, dict[str, dict]] = {t: {} for t in TABLES}
    try:
        cursor = 0
        while True:
            page = call("GET", f"/api/sync/pull?since={cursor}&limit=1000")
            for c in page["changes"]:
                if c["table"] in TABLES:
                    out[c["table"]][c["data"]["id"]] = c["data"]
            cursor = page["cursor"]
            if not page.get("hasMore"):
                break
    finally:
        call("POST", "/api/auth/logout")
    # Food entries keep their tombstones (they keep the time of a meal without a record); the others go.
    return {
        t: [r for r in records.values() if t == "foodEntries" or not r.get("deleted")] for t, records in out.items()
    }
