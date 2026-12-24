"""Diagnostics without token, address, list names or texts."""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.core import HomeAssistant

from .const import CONF_TOKEN, CONF_URL
from .coordinator import FleischTeufelConfigEntry

TO_REDACT = {CONF_TOKEN, CONF_URL}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: FleischTeufelConfigEntry
) -> dict[str, Any]:
    """Counts only: the names and texts are the person's own."""
    coordinator = entry.runtime_data
    return {
        "entry": async_redact_data(dict(entry.data), TO_REDACT),
        "last_update_success": coordinator.last_update_success,
        "update_interval_seconds": (
            coordinator.update_interval.total_seconds() if coordinator.update_interval else None
        ),
        "lists": [
            {"open": lst.open_count, "done": lst.done_count, "entries": len(lst.entries)}
            for lst in (coordinator.data or {}).values()
        ],
    }
