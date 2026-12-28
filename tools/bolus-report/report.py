# /// script
# requires-python = ">=3.12"
# dependencies = ["tconnectsync==3.0.3", "arrow"]
# ///
"""Bolus report: the diary meals with bolus advice against the pump (Tandem Source) and the G7.

    uv run tools/bolus-report/report.py --since 2026-12-08 [--until 2027-01-10]

Reads TCONNECT_EMAIL, TCONNECT_PASSWORD, PUMP_SERIAL_NUMBER, FT_URL, FT_EMAIL, FT_PASSWORD from ~/.env
and blanks their values in every output. Writes docs/research/medizinisch/auswertungen/bolus-report-<today>.md (git-ignored locally).
Plan docs/plans/2026-12-bolus-empfehlung.md, Block 6.
"""

from __future__ import annotations

import argparse
import io
import json
import logging
import os
import subprocess
import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
KEYS = ("TCONNECT_EMAIL", "TCONNECT_PASSWORD", "PUMP_SERIAL_NUMBER", "FT_URL", "FT_EMAIL", "FT_PASSWORD")
TZ = ZoneInfo("Europe/Berlin")


def read_secrets() -> dict[str, str]:
    found = {}
    for line in (Path.home() / ".env").read_text().splitlines():
        k, _, v = line.partition("=")
        if k in KEYS:
            found[k] = v.strip()
    missing = [k for k in KEYS if not found.get(k)]
    if missing:
        raise SystemExit(f"In ~/.env fehlt: {', '.join(missing)}")
    return found


class Redact(io.TextIOBase):
    """Blanks the secrets in everything written to stdout and stderr (as in the Tandem spike)."""

    def __init__(self, inner, secrets: dict[str, str]):
        self.inner = inner
        self.values = [v for v in secrets.values() if v]

    def write(self, s):
        for v in self.values:
            s = s.replace(v, "***")
        return self.inner.write(s)

    def flush(self):
        self.inner.flush()


def epoch(day: str, end: bool = False) -> float:
    d = datetime.combine(date.fromisoformat(day), datetime.min.time(), TZ)
    return (d + timedelta(days=1) if end else d).timestamp()


def meals_with_advice(records: dict, since: str, until: str) -> list[dict]:
    """advice.ts: the app's own code builds the meals and their advice."""
    payload = json.dumps(
        {
            "since": since,
            "until": until,
            "diaryMeals": records["diaryMeals"],
            "foodEntries": records["foodEntries"],
            "settings": next(iter(records["settings"]), None),
        }
    )
    out = subprocess.run(
        ["pnpm", "--silent", "--filter", "@ft/api", "exec", "tsx", str(HERE / "advice.ts")],
        input=payload,
        capture_output=True,
        text=True,
        cwd=ROOT,
        check=True,
    )
    return json.loads(out.stdout)


def glucose_rules() -> dict[int, dict]:
    """The glucose rows of every rule version (shared bolus.ts, via advice.ts)."""
    out = subprocess.run(
        ["pnpm", "--silent", "--filter", "@ft/api", "exec", "tsx", str(HERE / "advice.ts"), "--rules"],
        capture_output=True,
        text=True,
        cwd=ROOT,
        check=True,
    )
    return {int(k): v for k, v in json.loads(out.stdout).items()}


def suggested_rows(queries: list[dict]) -> dict[str, str | None]:
    """The row the app suggests for each query (shared bolusPreselect.ts, via advice.ts)."""
    if not queries:
        return {}
    out = subprocess.run(
        ["pnpm", "--silent", "--filter", "@ft/api", "exec", "tsx", str(HERE / "advice.ts"), "--preselect"],
        input=json.dumps(queries),
        capture_output=True,
        text=True,
        cwd=ROOT,
        check=True,
    )
    return json.loads(out.stdout)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--since", required=True, help="erster Tag, JJJJ-MM-TT")
    parser.add_argument("--until", default=date.today().isoformat(), help="letzter Tag, JJJJ-MM-TT (Standard heute)")
    parser.add_argument("--out", type=Path, default=None, help="Datei des Berichts")
    args = parser.parse_args()

    secrets = read_secrets()
    os.environ.update(
        TCONNECT_EMAIL=secrets["TCONNECT_EMAIL"],
        TCONNECT_PASSWORD=secrets["TCONNECT_PASSWORD"],
        PUMP_SERIAL_NUMBER=secrets["PUMP_SERIAL_NUMBER"],
        TCONNECT_REGION="EU",
        TIMEZONE_NAME="Europe/Berlin",
        CACHE_CREDENTIALS="false",
    )
    sys.stdout, sys.stderr = Redact(sys.stdout, secrets), Redact(sys.stderr, secrets)
    logging.basicConfig(level=logging.WARNING, stream=sys.stderr)
    sys.path.insert(0, str(HERE))
    import analysis
    import ft_client
    import render
    import tandem

    print("Fleisch-Teufel: Sync-Pull (nur lesen) ...")
    records = ft_client.pull(secrets["FT_URL"], secrets["FT_EMAIL"], secrets["FT_PASSWORD"])
    raw_meals = meals_with_advice(records, args.since, args.until)
    meals = [
        analysis.Meal(
            id=m["id"],
            date=m["date"],
            name=m["name"],
            eaten_at=m["eatenAt"] / 1000,
            advice=m["advice"],
            frozen=m["frozen"],
        )
        for m in raw_meals
    ]
    trainings = [
        e["loggedAt"] / 1000
        for e in records["exerciseEntries"]
        if e.get("typeKey") != "steps" and args.since <= e["date"] <= args.until
    ]
    print(f"  {len(meals)} Tagesmahlzeiten mit Empfehlung, {len(trainings)} Trainings")

    # A bolus up to 2 h before the first meal and 5 h after the last one count.
    start = date.fromisoformat(args.since) - timedelta(days=1)
    end = date.fromisoformat(args.until) + timedelta(days=1)
    print("Tandem Source: Ereignisse der Pumpe ...")
    events = tandem.fetch_events(
        secrets["TCONNECT_EMAIL"],
        secrets["TCONNECT_PASSWORD"],
        secrets["PUMP_SERIAL_NUMBER"],
        start.isoformat(),
        end.isoformat(),
    )
    boluses, cgm, basal, clocks = tandem.convert(events)
    print(f"  {len(boluses)} Boli, {len(cgm)} G7-Werte, {len(basal)} Basal-Änderungen, {len(clocks)} Uhr-Änderungen")

    rules = glucose_rules()
    queries = analysis.preselect_queries(meals, analysis.match_meals(meals, boluses), cgm, rules)
    evaluated, checked = analysis.evaluate(
        meals,
        boluses,
        cgm,
        basal,
        clocks,
        trainings,
        rules,
        epoch(args.since),
        epoch(args.until, end=True),
        suggested_rows(queries),
    )
    text = render.render(evaluated, checked, args.since, args.until, time.time())
    out = args.out or ROOT / "docs" / "research" / "medizinisch" / "auswertungen" / f"bolus-report-{date.today().isoformat()}.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text)
    print(f"Bericht: {out}")


if __name__ == "__main__":
    main()
