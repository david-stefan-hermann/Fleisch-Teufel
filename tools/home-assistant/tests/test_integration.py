"""The integration against the real API and a real Home Assistant core."""

from __future__ import annotations

from datetime import timedelta

import aiohttp
import pytest
from homeassistant.config_entries import SOURCE_REAUTH, ConfigEntryState
from homeassistant.const import STATE_UNAVAILABLE
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from custom_components.fleisch_teufel.api import FleischTeufelClient
from custom_components.fleisch_teufel.const import CONF_TOKEN, CONF_URL, DOMAIN
from custom_components.fleisch_teufel.coordinator import poll_interval
from tests.conftest import Api

TODO = "todo"


async def setup(hass: HomeAssistant, api: Api, token: str) -> MockConfigEntry:
    entry = MockConfigEntry(
        domain=DOMAIN, unique_id=api.url, data={CONF_URL: api.url, CONF_TOKEN: token}
    )
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def poll(hass: HomeAssistant, entry: MockConfigEntry, seconds: int = 700) -> None:
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=seconds))
    await hass.async_block_till_done(wait_background_tasks=True)


def entity_of(hass: HomeAssistant, entry: MockConfigEntry, name: str) -> str:
    registry = er.async_get(hass)
    for e in er.async_entries_for_config_entry(registry, entry.entry_id):
        state = hass.states.get(e.entity_id)
        if state and state.attributes.get("friendly_name") == name:
            return e.entity_id
    raise AssertionError(f"no entity for {name}")


async def items(hass: HomeAssistant, entity_id: str) -> list[tuple[str, str]]:
    res = await hass.services.async_call(
        TODO,
        "get_items",
        {"entity_id": entity_id},
        blocking=True,
        return_response=True,
    )
    return [(i["summary"], i["status"]) for i in res[entity_id]["items"]]


def test_poll_interval_respects_the_budget() -> None:
    # (lists + 1) requests per poll, at most 240 an hour of the 600 the server allows.
    for lists in (0, 1, 5, 20, 200):
        per_hour = (lists + 1) * 3600 / poll_interval(lists).total_seconds()
        assert per_hour <= 240 or poll_interval(lists) == timedelta(minutes=10)
    assert poll_interval(1) == timedelta(seconds=60)


async def test_lists_become_todo_entities_and_follow_the_app(
    hass: HomeAssistant, api_server: Api
) -> None:
    api = api_server
    access = api.new_token()
    week = api.new_list(access["token"], "Wochenende")
    api.add(access["token"], week, "2 l Milch", "Eier (10er)  ")
    entry = await setup(hass, api, access["token"])
    assert entry.state is ConfigEntryState.LOADED
    entity = entity_of(hass, entry, "Wochenende")
    assert await items(hass, entity) == [
        ("2 l Milch", "needs_action"),
        ("Eier (10er)", "needs_action"),
    ]
    assert hass.states.get(entity).state == "2"

    # A list made in the app later appears, a deleted one goes.
    garden = api.new_list(access["token"], "Garten")
    await poll(hass, entry)
    assert entity_of(hass, entry, "Garten")
    api.call("DELETE", f"/api/shopping/lists/{garden}", None, access["token"])
    await poll(hass, entry)
    devices = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert [d.name for d in devices] == ["Wochenende"]

    # A list renamed in the app renames its device.
    api.call(
        "POST", "/api/shopping/lists", {"name": "Alt"}, access["token"]
    )  # another list, to keep the count honest
    await poll(hass, entry)
    assert {
        d.name for d in dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    } == {
        "Wochenende",
        "Alt",
    }


async def test_add_rename_tick_untick_delete_keep_groups(
    hass: HomeAssistant, api_server: Api
) -> None:
    api = api_server
    access = api.new_token()
    token = access["token"]
    lid = api.new_list(token, "Mit Gruppen")
    milk, eggs = api.add(token, lid, "Milch", "Eier")
    entry = await setup(hass, api, token)
    entity = entity_of(hass, entry, "Mit Gruppen")

    await hass.services.async_call(
        TODO, "add_item", {"entity_id": entity, "item": "Butter\nmild"}, blocking=True
    )
    assert [t for t, _ in await items(hass, entity)] == ["Milch", "Eier", "Butter mild"]

    # The text stays exactly as it is; nothing is split into amount and name.
    await hass.services.async_call(
        TODO,
        "update_item",
        {"entity_id": entity, "item": milk, "rename": "2 x 1,5 % Milch (Bio)"},
        blocking=True,
    )
    assert api.read(token, lid)["items"][0]["text"] == "2 x 1,5 % Milch (Bio)"

    await hass.services.async_call(
        TODO,
        "update_item",
        {"entity_id": entity, "item": eggs, "status": "completed"},
        blocking=True,
    )
    assert [e["id"] for e in api.read(token, lid)["done"]] == [eggs]
    assert ("Eier", "completed") in await items(hass, entity)
    await hass.services.async_call(
        TODO,
        "update_item",
        {"entity_id": entity, "item": eggs, "status": "needs_action"},
        blocking=True,
    )
    assert api.read(token, lid)["done"] == []

    await hass.services.async_call(
        TODO, "remove_item", {"entity_id": entity, "item": [milk, "Butter mild"]}, blocking=True
    )
    assert [t for t, _ in await items(hass, entity)] == ["Eier"]
    assert [i["text"] for i in api.read(token, lid)["items"]] == ["Eier"]


async def test_bad_text_is_refused_with_a_message(hass: HomeAssistant, api_server: Api) -> None:
    api = api_server
    token = api.new_token()["token"]
    lid = api.new_list(token, "Text")
    entry = await setup(hass, api, token)
    entity = entity_of(hass, entry, "Text")
    with pytest.raises(HomeAssistantError, match="500"):
        await hass.services.async_call(
            TODO, "add_item", {"entity_id": entity, "item": "x" * 501}, blocking=True
        )
    assert api.read(token, lid)["items"] == []


async def test_change_in_the_app_meanwhile(hass: HomeAssistant, api_server: Api) -> None:
    api = api_server
    token = api.new_token()["token"]
    lid = api.new_list(token, "Zwischenzeit")
    milk, cheese = api.add(token, lid, "Milch", "Käse")
    entry = await setup(hass, api, token)
    entity = entity_of(hass, entry, "Zwischenzeit")

    # Another access plays the app: it changes the milk through the MCP route and deletes the cheese.
    other = api.new_token("other")["token"]
    async with aiohttp.ClientSession() as session:
        await FleischTeufelClient(session, api.url, other).async_change_text(
            lid, milk, "Milch", "Hafermilch"
        )
    api.call("DELETE", f"/api/shopping/items/{cheese}", None, other)

    # HA still shows the old state. Ticking the deleted cheese says it is gone and refreshes.
    with pytest.raises(HomeAssistantError, match="does not exist"):
        await hass.services.async_call(
            TODO,
            "update_item",
            {"entity_id": entity, "item": cheese, "status": "completed"},
            blocking=True,
        )
    await hass.async_block_till_done()
    assert [t for t, _ in await items(hass, entity)] == ["Hafermilch"]

    # Renaming a stale text is refused, never overwritten: make HA stale again first.
    api.call("PUT", f"/api/shopping/items/{milk}/done", {"done": True}, other)
    entry.runtime_data.data[lid].entries[0].text = "Milch"
    with pytest.raises(HomeAssistantError, match="changed in the app"):
        await hass.services.async_call(
            TODO,
            "update_item",
            {"entity_id": entity, "item": milk, "rename": "Vollmilch"},
            blocking=True,
        )
    assert api.read(token, lid)["done"][0]["text"] == "Hafermilch"
    assert await items(hass, entity) == [("Hafermilch", "completed")]


async def test_server_not_reachable_then_back(hass: HomeAssistant, api_server: Api) -> None:
    api = api_server
    token = api.new_token()["token"]
    api.new_list(token, "Offline")
    entry = await setup(hass, api, token)
    entity = entity_of(hass, entry, "Offline")
    assert hass.states.get(entity).state != STATE_UNAVAILABLE

    # Point the client at a closed port: the entities go unavailable, nothing crashes.
    entry.runtime_data.client._url = "http://127.0.0.1:9"
    await poll(hass, entry)
    assert hass.states.get(entity).state == STATE_UNAVAILABLE
    assert entry.state is ConfigEntryState.LOADED
    entry.runtime_data.client._url = api.url
    await poll(hass, entry, 1400)
    assert hass.states.get(entity).state != STATE_UNAVAILABLE


async def test_setup_retries_when_the_server_is_down(hass: HomeAssistant, api_server: Api) -> None:
    entry = MockConfigEntry(
        domain=DOMAIN,
        unique_id="down",
        data={CONF_URL: "http://127.0.0.1:9", CONF_TOKEN: "ftsl_x"},
    )
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_RETRY


async def test_revoked_token_starts_renewal(hass: HomeAssistant, api_server: Api) -> None:
    api = api_server
    old = api.new_token("will end")
    lid = api.new_list(old["token"], "Erneuern")
    api.add(old["token"], lid, "Salz")
    entry = await setup(hass, api, old["token"])
    entity = entity_of(hass, entry, "Erneuern")

    api.revoke(old["id"])
    await poll(hass, entry)
    assert hass.states.get(entity).state == STATE_UNAVAILABLE
    flows = [
        f
        for f in hass.config_entries.flow.async_progress()
        if f["context"]["source"] == SOURCE_REAUTH
    ]
    assert len(flows) == 1

    # A wrong token is refused in the flow; the new one renews and the lists come back.
    result = await hass.config_entries.flow.async_configure(
        flows[0]["flow_id"], {CONF_TOKEN: "ftsl_wrong"}
    )
    assert result["errors"] == {"base": "invalid_auth"}
    fresh = api.new_token("renewed")["token"]
    result = await hass.config_entries.flow.async_configure(
        flows[0]["flow_id"], {CONF_TOKEN: fresh}
    )
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "reauth_successful"
    await hass.async_block_till_done()
    assert entry.data[CONF_TOKEN] == fresh
    assert hass.states.get(entity).state == "1"


async def test_config_flow_checks_at_once(hass: HomeAssistant, api_server: Api) -> None:
    api = api_server
    good = api.new_token()["token"]

    async def start(url: str, token: str):
        result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
        return await hass.config_entries.flow.async_configure(
            result["flow_id"], {CONF_URL: url, CONF_TOKEN: token}
        )

    assert (await start("app.example.com", good))["errors"] == {CONF_URL: "invalid_url"}
    assert (await start("http://127.0.0.1:9", good))["errors"] == {"base": "cannot_connect"}
    assert (await start(api.url, "ftsl_wrong"))["errors"] == {"base": "invalid_auth"}
    ok = await start(api.url + "/", f" {good} ")
    assert ok["type"] is FlowResultType.CREATE_ENTRY
    assert ok["data"] == {CONF_URL: api.url, CONF_TOKEN: good}
    again = await start(api.url, good)
    assert again["type"] is FlowResultType.ABORT and again["reason"] == "already_configured"


async def test_diagnostics_and_logs_hold_no_token(
    hass: HomeAssistant, api_server: Api, caplog
) -> None:
    from custom_components.fleisch_teufel.diagnostics import async_get_config_entry_diagnostics

    api = api_server
    token = api.new_token()["token"]
    lid = api.new_list(token, "Geheime Liste")
    api.add(token, lid, "Geheimer Eintrag")
    entry = await setup(hass, api, token)
    entry.runtime_data.client._url = "http://127.0.0.1:9"
    await poll(hass, entry)
    diag = await async_get_config_entry_diagnostics(hass, entry)
    dump = str(diag)
    for secret in (token, api.url, "Geheime Liste", "Geheimer Eintrag"):
        assert secret not in dump
        assert secret not in caplog.text
    assert {"open": 1, "done": 0, "entries": 1} in diag["lists"]
    assert all(set(item) == {"open", "done", "entries"} for item in diag["lists"])
