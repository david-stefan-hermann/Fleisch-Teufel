"""Tests run against the real API of the repo with a throwaway database, never a real server.

`api_server` starts `pnpm --filter @ft/api dev` (embedded PostgreSQL) in a temporary folder on free ports and
stops it afterwards. Needs `pnpm install` in the repo once.
"""

from __future__ import annotations

import json
import os
import shutil
import signal
import socket
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from typing import Any

import pytest
import pytest_socket

REPO = Path(__file__).resolve().parents[3]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Api:
    """The running server and the person's session, to play the app."""

    def __init__(self, url: str) -> None:
        self.url = url
        self.cookie = ""

    def call(self, method: str, path: str, body: Any = None, token: str | None = None) -> Any:
        headers = {"content-type": "application/json"}
        if token:
            headers["authorization"] = f"Bearer {token}"
        else:
            headers["cookie"] = self.cookie
        req = urllib.request.Request(
            self.url + path,
            method=method,
            headers=headers,
            data=None if body is None else json.dumps(body).encode(),
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            if path == "/api/auth/register":
                self.cookie = resp.headers["set-cookie"].split(";")[0]
            return json.loads(resp.read() or b"{}")

    def new_token(self, name: str = "Home Assistant") -> dict[str, str]:
        return self.call("POST", "/api/shopping/tokens", {"name": name})

    def revoke(self, token_id: str) -> None:
        self.call("DELETE", f"/api/shopping/tokens/{token_id}")

    def new_list(self, token: str, name: str) -> str:
        return self.call("POST", "/api/shopping/lists", {"name": name}, token)["id"]

    def add(self, token: str, list_id: str, *texts: str) -> list[str]:
        items = [{"text": t} for t in texts]
        res = self.call("POST", f"/api/shopping/lists/{list_id}/items", {"items": items}, token)
        return [i["id"] for i in res["items"]]

    def read(self, token: str, list_id: str) -> dict[str, Any]:
        return self.call("GET", f"/api/shopping/lists/{list_id}", None, token)


@pytest.fixture(scope="session")
def api_server():
    pytest_socket.enable_socket()
    pnpm = shutil.which("pnpm")
    if pnpm is None:
        pytest.skip("pnpm is needed to start the API")
    tmp = tempfile.mkdtemp(prefix="ft-ha-test-")
    port, db_port = _free_port(), _free_port()
    env = {
        **os.environ,
        "PORT": str(port),
        "DEV_DB_PORT": str(db_port),
        "DEV_DB_DIR": f"{tmp}/db",
        "DEV_DB_FRESH": "1",
        "ALLOW_REGISTRATION": "true",
        "NODE_ENV": "development",
    }
    proc = subprocess.Popen(
        [pnpm, "--filter", "@ft/api", "dev"],
        cwd=REPO,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    url = f"http://127.0.0.1:{port}"
    try:
        deadline = time.time() + 120
        while time.time() < deadline:
            try:
                urllib.request.urlopen(url + "/health", timeout=2)
                break
            except OSError:
                if proc.poll() is not None:
                    pytest.fail("the API did not start")
                time.sleep(1)
        else:
            pytest.fail("the API did not start in time")
        api = Api(url)
        api.call(
            "POST",
            "/api/auth/register",
            {"email": "ha-test@example.com", "password": "correct-horse-battery-1"},
        )
        yield api
    finally:
        os.killpg(proc.pid, signal.SIGTERM)
        try:
            proc.wait(20)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
        shutil.rmtree(tmp, ignore_errors=True)


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Lets Home Assistant load `custom_components` of this folder."""


@pytest.fixture(autouse=True)
def allow_sockets(socket_enabled):
    """The tests talk to the local server for real."""
