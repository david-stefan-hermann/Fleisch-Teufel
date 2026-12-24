"""One coordinator that reads all lists of one access."""

from __future__ import annotations

import logging
import math
from datetime import timedelta

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import (
    CannotConnect,
    FleischTeufelClient,
    FleischTeufelError,
    InvalidAuth,
    NotFound,
    RateLimited,
    ShoppingList,
)
from .const import DOMAIN, MAX_POLL_INTERVAL, MIN_POLL_INTERVAL, POLL_BUDGET_PER_HOUR

_LOGGER = logging.getLogger(__name__)

type FleischTeufelConfigEntry = ConfigEntry[FleischTeufelCoordinator]


def poll_interval(list_count: int) -> timedelta:
    """Seconds between two polls so that (lists + 1) requests stay within the budget."""
    seconds = math.ceil((list_count + 1) * 3600 / POLL_BUDGET_PER_HOUR)
    return min(max(timedelta(seconds=seconds), MIN_POLL_INTERVAL), MAX_POLL_INTERVAL)


class FleischTeufelCoordinator(DataUpdateCoordinator[dict[str, ShoppingList]]):
    """Data: the lists by id, in the app's order."""

    config_entry: FleischTeufelConfigEntry

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FleischTeufelConfigEntry,
        client: FleischTeufelClient,
    ) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=MIN_POLL_INTERVAL,
        )
        self.client = client

    async def _async_update_data(self) -> dict[str, ShoppingList]:
        try:
            summaries = await self.client.async_get_lists()
            lists: dict[str, ShoppingList] = {}
            for summary in summaries:
                try:
                    lists[summary["id"]] = await self.client.async_get_list(summary["id"])
                except NotFound:
                    continue  # deleted between the two requests
        except InvalidAuth as err:
            raise ConfigEntryAuthFailed(
                translation_domain=DOMAIN, translation_key="auth_failed"
            ) from err
        except RateLimited as err:
            if err.retry_after:
                self.update_interval = max(
                    self.update_interval or MIN_POLL_INTERVAL,
                    timedelta(seconds=err.retry_after + 5),
                )
            raise UpdateFailed(translation_domain=DOMAIN, translation_key="rate_limited") from err
        except CannotConnect as err:
            raise UpdateFailed(translation_domain=DOMAIN, translation_key="cannot_connect") from err
        except FleischTeufelError as err:
            raise UpdateFailed(translation_domain=DOMAIN, translation_key="server_error") from err
        self.update_interval = poll_interval(len(lists))
        return lists

    async def async_refresh_list(self, list_id: str) -> None:
        """After a change of ours: read just that list again (two requests at most)."""
        try:
            fresh = await self.client.async_get_list(list_id)
        except NotFound:
            await self.async_request_refresh()
            return
        except FleischTeufelError:
            return  # the next poll will tell
        self.async_set_updated_data({**(self.data or {}), list_id: fresh})
