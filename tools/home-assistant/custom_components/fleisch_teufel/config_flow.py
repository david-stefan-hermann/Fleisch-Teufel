"""Setup in the UI: address and access token, checked at once."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any
from urllib.parse import urlsplit

import voluptuous as vol
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)

from .api import (
    CannotConnect,
    FleischTeufelClient,
    FleischTeufelError,
    InvalidAuth,
    RateLimited,
    normalize_url,
)
from .const import CONF_TOKEN, CONF_URL, DOMAIN

_URL = TextSelector(TextSelectorConfig(type=TextSelectorType.URL, autocomplete="url"))
_TOKEN = TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))


class FleischTeufelConfigFlow(ConfigFlow, domain=DOMAIN):
    """One entry per server address."""

    VERSION = 1

    async def _check(self, url: str, token: str) -> str | None:
        """Reads the lists once; returns the key of the error, or None when it works."""
        client = FleischTeufelClient(async_get_clientsession(self.hass), url, token.strip())
        try:
            await client.async_get_lists()
        except InvalidAuth:
            return "invalid_auth"
        except RateLimited:
            return "rate_limited"
        except CannotConnect:
            return "cannot_connect"
        except FleischTeufelError:
            return "unknown"
        return None

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Address and token."""
        errors: dict[str, str] = {}
        if user_input is not None:
            url = normalize_url(user_input[CONF_URL])
            if url is None:
                errors[CONF_URL] = "invalid_url"
            else:
                if error := await self._check(url, user_input[CONF_TOKEN]):
                    errors["base"] = error
                else:
                    await self.async_set_unique_id(url.lower())
                    self._abort_if_unique_id_configured()
                    return self.async_create_entry(
                        title=urlsplit(url).netloc,
                        data={CONF_URL: url, CONF_TOKEN: user_input[CONF_TOKEN].strip()},
                    )
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(
                vol.Schema({vol.Required(CONF_URL): _URL, vol.Required(CONF_TOKEN): _TOKEN}),
                user_input and {CONF_URL: user_input.get(CONF_URL)},
            ),
            errors=errors,
        )

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        """The access was ended or is wrong: ask for a new token."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """New token for the same address."""
        entry = self._get_reauth_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            if error := await self._check(entry.data[CONF_URL], user_input[CONF_TOKEN]):
                errors["base"] = error
            else:
                return self.async_update_reload_and_abort(
                    entry, data_updates={CONF_TOKEN: user_input[CONF_TOKEN].strip()}
                )
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=vol.Schema({vol.Required(CONF_TOKEN): _TOKEN}),
            description_placeholders={"url": entry.data[CONF_URL]},
            errors=errors,
        )

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Move to another address or token."""
        entry = self._get_reconfigure_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            url = normalize_url(user_input[CONF_URL])
            if url is None:
                errors[CONF_URL] = "invalid_url"
            else:
                if error := await self._check(url, user_input[CONF_TOKEN]):
                    errors["base"] = error
                else:
                    await self.async_set_unique_id(url.lower())
                    self._abort_if_unique_id_mismatch(reason="wrong_server")
                    return self.async_update_reload_and_abort(
                        entry,
                        data_updates={CONF_URL: url, CONF_TOKEN: user_input[CONF_TOKEN].strip()},
                    )
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=self.add_suggested_values_to_schema(
                vol.Schema({vol.Required(CONF_URL): _URL, vol.Required(CONF_TOKEN): _TOKEN}),
                {CONF_URL: entry.data[CONF_URL]},
            ),
            errors=errors,
        )
