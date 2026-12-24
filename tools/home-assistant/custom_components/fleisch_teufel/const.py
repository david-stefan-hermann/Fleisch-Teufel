"""Constants of the Fleisch-Teufel shopping list integration."""

from __future__ import annotations

from datetime import timedelta

DOMAIN = "fleisch_teufel"
MANUFACTURER = "Fleisch-Teufel"

CONF_URL = "url"
CONF_TOKEN = "access_token"

# The server allows 600 requests an hour per access. A poll costs one request for
# the lists plus one per list, so the interval grows with the number of lists and
# keeps the integration at or below POLL_BUDGET_PER_HOUR, leaving room for writes
# and for the person's other programs that may share the access.
POLL_BUDGET_PER_HOUR = 240
MIN_POLL_INTERVAL = timedelta(seconds=60)
MAX_POLL_INTERVAL = timedelta(minutes=10)

# The server cuts longer texts off with an error; it does not split them.
MAX_TEXT_LENGTH = 500
REQUEST_TIMEOUT = 20
