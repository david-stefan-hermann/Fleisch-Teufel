"""Shopping lists of the app Fleisch-Teufel as to-do lists."""

from __future__ import annotations

from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import FleischTeufelClient
from .const import CONF_TOKEN, CONF_URL
from .coordinator import FleischTeufelConfigEntry, FleischTeufelCoordinator

PLATFORMS = [Platform.TODO]


async def async_setup_entry(hass: HomeAssistant, entry: FleischTeufelConfigEntry) -> bool:
    """Sets up one access: the first read decides whether the entry loads."""
    client = FleischTeufelClient(
        async_get_clientsession(hass), entry.data[CONF_URL], entry.data[CONF_TOKEN]
    )
    coordinator = FleischTeufelCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: FleischTeufelConfigEntry) -> bool:
    """Unloads the entry."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
