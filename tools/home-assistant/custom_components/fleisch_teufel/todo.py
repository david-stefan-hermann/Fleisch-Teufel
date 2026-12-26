"""The shopping lists as to-do lists."""

from __future__ import annotations

import uuid

from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
    TodoListEntityFeature,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .api import (
    CannotConnect,
    FleischTeufelError,
    InvalidAuth,
    InvalidInput,
    LimitReached,
    NotFound,
    RateLimited,
    Refused,
)
from .const import DOMAIN, MANUFACTURER, MAX_TEXT_LENGTH
from .coordinator import FleischTeufelConfigEntry, FleischTeufelCoordinator

PARALLEL_UPDATES = 1


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FleischTeufelConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """One entity per list; lists made or deleted later come and go."""
    coordinator = entry.runtime_data
    known: set[str] = set()

    @callback
    def _sync() -> None:
        lists = coordinator.data or {}
        new = [lid for lid in lists if lid not in known]
        known.update(new)
        if new:
            async_add_entities(FleischTeufelTodoList(coordinator, lid) for lid in new)
        registry = dr.async_get(hass)
        for lid in list(known):
            device = _find_device(registry, entry, lid)
            if lid not in lists:
                known.discard(lid)
                if device:
                    registry.async_remove_device(device.id)
            elif device and device.name != lists[lid].name:
                registry.async_update_device(device.id, name=lists[lid].name)

    _sync()
    entry.async_on_unload(coordinator.async_add_listener(_sync))


def _find_device(
    registry: dr.DeviceRegistry, entry: FleischTeufelConfigEntry, list_id: str
) -> dr.DeviceEntry | None:
    """The device of one list; `async_get_device` is deprecated since 2026.12 (removed 2027.8)."""
    identifier = _identifier(entry, list_id)
    if hasattr(registry, "async_get_device_by_identifier"):
        return registry.async_get_device_by_identifier(identifier, entry.entry_id)
    return registry.async_get_device(identifiers={identifier})  # Home Assistant before 2026.12


def _identifier(entry: FleischTeufelConfigEntry, list_id: str) -> tuple[str, str]:
    return (DOMAIN, f"{entry.entry_id}_{list_id}")


def _error(key: str, **placeholders: str) -> HomeAssistantError:
    return HomeAssistantError(
        translation_domain=DOMAIN, translation_key=key, translation_placeholders=placeholders
    )


class FleischTeufelTodoList(CoordinatorEntity[FleischTeufelCoordinator], TodoListEntity):
    """A shopping list. Its device carries the list's name, so the entity is called like the list."""

    _attr_has_entity_name = True
    _attr_name = None
    _attr_supported_features = (
        TodoListEntityFeature.CREATE_TODO_ITEM
        | TodoListEntityFeature.UPDATE_TODO_ITEM
        | TodoListEntityFeature.DELETE_TODO_ITEM
    )

    def __init__(self, coordinator: FleischTeufelCoordinator, list_id: str) -> None:
        super().__init__(coordinator)
        self._list_id = list_id
        entry = coordinator.config_entry
        self._attr_unique_id = f"{entry.entry_id}_{list_id}"
        self._attr_device_info = DeviceInfo(
            identifiers={_identifier(entry, list_id)},
            name=coordinator.data[list_id].name,
            manufacturer=MANUFACTURER,
            entry_type=dr.DeviceEntryType.SERVICE,
        )

    @property
    def available(self) -> bool:
        """Unavailable while the server cannot be read or the list is gone."""
        return super().available and self._list_id in (self.coordinator.data or {})

    @property
    def todo_items(self) -> list[TodoItem] | None:
        """Open entries in the app's order, then the ticked ones."""
        shopping_list = (self.coordinator.data or {}).get(self._list_id)
        if shopping_list is None:
            return None
        return [
            TodoItem(
                uid=e.id,
                summary=e.text,
                status=TodoItemStatus.COMPLETED if e.done else TodoItemStatus.NEEDS_ACTION,
            )
            for e in shopping_list.entries
        ]

    async def _run(self, call):
        """Runs one write and turns the client's errors into messages for the person."""
        try:
            return await call
        except InvalidAuth:
            self.coordinator.config_entry.async_start_reauth(self.hass)
            raise _error("auth_failed") from None
        except RateLimited:
            raise _error("rate_limited") from None
        except CannotConnect:
            raise _error("cannot_connect") from None
        except NotFound:
            await self.coordinator.async_request_refresh()
            raise _error("entry_not_found") from None
        except LimitReached:
            raise _error("limit_reached") from None
        except InvalidInput:
            raise _error("invalid_text") from None
        except Refused:
            await self.coordinator.async_refresh_list(self._list_id)
            raise _error("changed_meanwhile") from None
        except FleischTeufelError:
            raise _error("server_error") from None

    @staticmethod
    def _text(summary: str | None) -> str:
        text = " ".join((summary or "").split())
        if not text or len(text) > MAX_TEXT_LENGTH:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_text",
            )
        return text

    async def async_create_todo_item(self, item: TodoItem) -> None:
        """Adds an entry at the end, with an id of our own so that a repeat is harmless."""
        text = self._text(item.summary)
        client = self.coordinator.client
        await self._run(client.async_add_entry(self._list_id, f"ha-{uuid.uuid4().hex}", text))
        await self.coordinator.async_refresh_list(self._list_id)

    async def async_update_todo_item(self, item: TodoItem) -> None:
        """Renames and ticks. Nothing is rebuilt: group, place and photos stay."""
        shopping_list = self.coordinator.data[self._list_id]
        current = next((e for e in shopping_list.entries if e.id == item.uid), None)
        if current is None:
            raise _error("entry_not_found")
        client = self.coordinator.client
        if item.summary is not None and item.summary != current.text:
            text = self._text(item.summary)
            if text != current.text:
                await self._run(
                    client.async_change_text(self._list_id, current.id, current.text, text)
                )
        if item.status is not None and (item.status == TodoItemStatus.COMPLETED) != current.done:
            await self._run(
                client.async_set_done(current.id, item.status == TodoItemStatus.COMPLETED)
            )
        await self.coordinator.async_refresh_list(self._list_id)

    async def async_delete_todo_items(self, uids: list[str]) -> None:
        """Deletes entries for good; one that is gone already counts as done."""
        client = self.coordinator.client
        for uid in uids:
            try:
                await self._run(client.async_delete_entry(uid))
            except HomeAssistantError as err:
                if getattr(err, "translation_key", None) != "entry_not_found":
                    raise
        await self.coordinator.async_refresh_list(self._list_id)
