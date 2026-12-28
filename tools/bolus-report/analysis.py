"""Pure part of the bolus report: clocks, matching, pump values, glucose metrics, confounders, tables.

No network, no clock, no tconnectsync: everything comes in as plain data (times as epoch seconds, glucose
in mg/dl as the pump stores it), so the tests can feed invented series. Plan:
docs/plans/2026-12-bolus-empfehlung.md, Block 6.
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

MGDL_PER_MMOL = 18.016
LOW_MMOL = 3.9
HIGH_MMOL = 10.0
MIN = 60
HOUR = 3600

# Settings of this report (version 1). The evaluation doc listed them as proposals; fixed here.
MATCH_BEFORE_S = 2 * HOUR  # a meal bolus up to 2 h before the anchor
MATCH_AFTER_S = 1 * HOUR  # ... and up to 1 h after it
CARB_TOLERANCE_PCT = 0.30  # pump carbs vs meal carbs: 30 % or 15 g, the larger
CARB_TOLERANCE_G = 15
CLOCK_WINDOW = 5  # meals in a window of the clock check
CLOCK_JUMP_MIN = 45  # a window's median this far from the overall median is a clock offset
MAX_LEAD_MIN = 15  # `MAX_BOLUS_LEAD_MIN` of the app
LEAD_TOLERANCE_MIN = 5  # "followed": lead within 5 min
NOW_PCT_TOLERANCE = 10  # share given at once within 10 percentage points
DURATION_TOLERANCE_MIN = 30  # extended duration within 30 min
CGM_INTERVAL_S = 5 * MIN
CGM_MAX_GAP_SHARE = 0.2  # more than 20 % of the readings missing: no glucose metrics
START_VALUE_MAX_S = 10 * MIN
FALLING_MGDL_PER_MIN = -1.0  # Dexcom "↘" starts at -1 mg/dl per minute
TOO_FEW = 10  # below this many meals a row says "zu wenig Daten"


# ---------- input ----------


@dataclass
class Bolus:
    """One bolus of the pump, its events joined by bolusId."""

    id: int
    at: float  # request time (pump clock read as Europe/Berlin)
    carbs: float = 0.0
    automatic: bool = False  # Control-IQ (bolus source Algorithm, option AutomaticBolus)
    extended: bool = False
    now_pct: int = 100
    duration_min: int = 0
    correction_u: float = 0.0
    delivered_u: float = 0.0
    extended_cancelled: bool = False


@dataclass
class Cgm:
    at: float
    mgdl: float
    rate: float | None = None  # mg/dl per minute


@dataclass
class Basal:
    """A basal rate from `at` until the next change (U/h)."""

    at: float
    rate_u_h: float
    profile_u_h: float


@dataclass
class ClockChange:
    at: float
    kind: str  # "time" or "date"
    before: str
    after: str
    delta_min: float | None = None


@dataclass
class Meal:
    """A diary meal with advice (from advice.ts)."""

    id: str
    date: str
    name: str
    eaten_at: float
    advice: dict | None  # computed now with the rules of its day
    frozen: dict | None  # diaryMeals.bolus

    @property
    def confirmed_at(self) -> float | None:
        return self.frozen["confirmedAt"] / 1000 if self.frozen else None

    @property
    def anchor(self) -> float:
        return self.confirmed_at if self.confirmed_at is not None else self.eaten_at

    @property
    def shown(self) -> dict | None:
        """What the meal is judged against: the frozen advice, else the recomputed one."""
        return self.frozen or self.advice


# ---------- clocks ----------


def dst_changes(start: float, end: float, tz: str = "Europe/Berlin") -> list[float]:
    """Moments in [start, end] at which the offset of `tz` changes (summer and winter time)."""
    zone = ZoneInfo(tz)
    out = []
    t = datetime.fromtimestamp(start, zone)
    prev = t.utcoffset()
    while t.timestamp() <= end:
        nxt = t + timedelta(hours=1)
        if nxt.utcoffset() != prev:
            # Narrow down to the minute.
            lo, hi = t.timestamp(), nxt.timestamp()
            while hi - lo > 60:
                mid = (lo + hi) / 2
                if datetime.fromtimestamp(mid, zone).utcoffset() == prev:
                    lo = mid
                else:
                    hi = mid
            out.append(hi)
            prev = nxt.utcoffset()
        t = nxt
    return out


@dataclass
class ClockCheck:
    changes: list[ClockChange]
    # Periods [from, to) in which the pump clock may be off: no lead is computed there.
    suspect: list[tuple[float, float, str]] = field(default_factory=list)

    def is_suspect(self, at: float) -> bool:
        return any(a <= at < b for a, b, _ in self.suspect)


def check_clocks(
    changes: list[ClockChange],
    leads: list[tuple[float, float]],
    start: float,
    end: float,
    tz: str = "Europe/Berlin",
) -> ClockCheck:
    """
    `leads`: (confirmedAt, confirmedAt minus pump bolus time in minutes) of the checked, matched meals.
    Suspect: from each change of summer/winter time to the next time change at the pump (the t:slim does
    not move its clock by itself), and every run of `CLOCK_WINDOW` meals whose median lead lies more than
    `CLOCK_JUMP_MIN` from the overall median. Never corrected, only left out.
    """
    check = ClockCheck(changes=sorted(changes, key=lambda c: c.at))
    pump_times = [c.at for c in check.changes if c.kind == "time"]
    for t in dst_changes(start, end, tz):
        nxt = next((p for p in pump_times if p >= t), None)
        check.suspect.append(
            (t, nxt if nxt is not None else end + 1, "Zeitumstellung ohne Uhrzeit-Änderung an der Pumpe")
        )
    ordered = sorted(leads)
    if len(ordered) >= CLOCK_WINDOW:
        overall = statistics.median(d for _, d in ordered)
        for i in range(len(ordered) - CLOCK_WINDOW + 1):
            window = ordered[i : i + CLOCK_WINDOW]
            m = statistics.median(d for _, d in window)
            if abs(m - overall) > CLOCK_JUMP_MIN:
                check.suspect.append(
                    (window[0][0], window[-1][0] + 1, f"Versatz: Median {m:.0f} Min. statt {overall:.0f} Min.")
                )
    return check


# ---------- matching ----------


@dataclass
class Match:
    status: str  # "matched", "no_bolus", "ambiguous", "carbs_off"
    bolus: Bolus | None = None


def carbs_fit(meal_carbs: float, pump_carbs: float) -> bool:
    return abs(pump_carbs - meal_carbs) <= max(CARB_TOLERANCE_PCT * meal_carbs, CARB_TOLERANCE_G)


def match_meals(meals: list[Meal], boluses: list[Bolus]) -> dict[str, Match]:
    """
    A meal gets the one meal bolus (carbs above 0, never automatic) in 2 h before to 1 h after its anchor
    whose carbs fit; a bolus nearer to another meal's anchor is not this meal's.
    """
    food = [b for b in boluses if b.carbs > 0 and not b.automatic]
    out: dict[str, Match] = {}
    for meal in meals:
        carbs = (meal.shown or {}).get("carbsG", 0)
        window = [b for b in food if meal.anchor - MATCH_BEFORE_S <= b.at <= meal.anchor + MATCH_AFTER_S]
        if not window:
            out[meal.id] = Match("no_bolus")
            continue
        fitting = [b for b in window if carbs_fit(carbs, b.carbs)]
        if not fitting:
            out[meal.id] = Match("carbs_off")
            continue
        nearest = [
            b
            for b in fitting
            if all(abs(b.at - meal.anchor) <= abs(b.at - other.anchor) for other in meals if other.id != meal.id)
        ]
        out[meal.id] = Match("matched", nearest[0]) if len(fitting) == 1 and len(nearest) == 1 else Match("ambiguous")
    return out


# ---------- glucose ----------


def mmol(mgdl: float) -> float:
    return mgdl / MGDL_PER_MMOL


@dataclass
class Metrics:
    start_mmol: float | None
    start_rate: float | None
    early_low: bool
    late_low: bool
    peak_rise_mmol: float | None  # highest value in the first hour minus the start value
    late_high: bool
    tir_pct: float
    auto_insulin_u: float


def glucose_metrics(at: float, cgm: list[Cgm], boluses: list[Bolus], basal: list[Basal]) -> Metrics | None:
    """0 to 5 h after the bolus at `at`; None when more than 20 % of the readings are missing."""
    window = [c for c in cgm if at <= c.at < at + 5 * HOUR]
    expected = 5 * HOUR / CGM_INTERVAL_S
    if len(window) < expected * (1 - CGM_MAX_GAP_SHARE):
        return None
    near = min(cgm, key=lambda c: abs(c.at - at), default=None)
    start = near if near and abs(near.at - at) <= START_VALUE_MAX_S else None
    first_hour = [c.mgdl for c in window if c.at < at + HOUR]
    early = [c for c in window if c.at < at + 2 * HOUR]
    late = [c for c in window if c.at >= at + 2 * HOUR]
    in_range = [c for c in window if LOW_MMOL <= mmol(c.mgdl) <= HIGH_MMOL]
    return Metrics(
        start_mmol=mmol(start.mgdl) if start else None,
        start_rate=start.rate if start else None,
        early_low=any(mmol(c.mgdl) < LOW_MMOL for c in early),
        late_low=any(mmol(c.mgdl) < LOW_MMOL for c in late),
        peak_rise_mmol=mmol(max(first_hour) - start.mgdl) if start and first_hour else None,
        late_high=any(mmol(c.mgdl) > HIGH_MMOL for c in late),
        tir_pct=100 * len(in_range) / len(window),
        auto_insulin_u=automatic_insulin(at, at + 5 * HOUR, boluses, basal),
    )


def automatic_insulin(start: float, end: float, boluses: list[Bolus], basal: list[Basal]) -> float:
    """Automatic boluses plus basal above the profile (only the positive parts) in [start, end)."""
    total = sum(b.delivered_u for b in boluses if b.automatic and start <= b.at < end)
    steps = sorted(basal, key=lambda b: b.at)
    for i, b in enumerate(steps):
        to = steps[i + 1].at if i + 1 < len(steps) else end
        a, z = max(b.at, start), min(to, end)
        if z > a and b.rate_u_h > b.profile_u_h:
            total += (b.rate_u_h - b.profile_u_h) * (z - a) / HOUR
    return total


# ---------- followed ----------


def row_label(row: str, rules_glucose: dict) -> str:
    """The row as the panel names it under these rules ("high" exists from version 6)."""
    low, steady = (f"{rules_glucose[k]:.1f}".replace(".", ",") for k in ("lowMmol", "steadyFromMmol"))
    high_from = rules_glucose.get("highFromMmol")
    high = None if high_from is None else f"{high_from:.1f}".replace(".", ",")
    if row == "low":
        soon = rules_glucose.get("vorwahl")
        return f"unter {low}" if soon is None else f"unter {low} oder bald unter {soon['vorausschau_unter']:.1f}".replace(".", ",")
    if row == "falling":
        return f"{low} bis {steady} oder fallend"
    if row == "steady":
        return f"über {steady}" if high is None else f"{steady} bis {high}"
    return "hoch" if high is None else f"über {high}"


def glucose_row(start_mmol: float | None, start_rate: float | None, rules_glucose: dict) -> str | None:
    """The glucose row ("low", "falling", "steady", from version 6 "high") that fit at the bolus by the G7 under the
    rules up to version 7; None without a value. From version 8 the app's own code says it (`preselect_queries`)."""
    if start_mmol is None:
        return None
    if start_mmol < rules_glucose["lowMmol"]:
        return "low"
    falling = start_rate is not None and start_rate <= FALLING_MGDL_PER_MIN
    if start_mmol <= rules_glucose["steadyFromMmol"] or falling:
        return "falling"
    high_from = rules_glucose.get("highFromMmol")
    return "high" if high_from is not None and start_mmol > high_from else "steady"


def preselect_queries(
    meals: list[Meal], matches: dict[str, Match], cgm: list[Cgm], rules_glucose: dict[int, dict]
) -> list[dict]:
    """What advice.ts --preselect needs for every matched meal whose rules suggest a row (from version 8): the
    readings up to the bolus. How old and how many they must be is for the rules to say, not for this file."""
    out = []
    for meal in meals:
        bolus = matches[meal.id].bolus
        version = (meal.shown or {}).get("rules", 1)
        if bolus is None or "vorwahl" not in rules_glucose.get(version, {}):
            continue
        readings = [
            {"at": round(c.at * 1000), "mgdl": c.mgdl} for c in cgm if bolus.at - HOUR <= c.at <= bolus.at
        ]
        out.append({"id": meal.id, "rules": version, "now": round(bolus.at * 1000), "readings": readings})
    return out


def row_lead(row: str, lead: float, extended_min: float, rules_glucose: dict) -> float | None:
    """The lead of a glucose row (None: eat first). Rows as in the app's panel (`bolusGlucoseLead`)."""
    if row == "low":
        return None
    if row == "falling":
        return min(lead, rules_glucose["cappedLeadMin"])
    if row == "high" and extended_min == 0:
        return min(rules_glucose.get("highLeadMin", lead), MAX_LEAD_MIN)
    return lead


def expected_lead(shown: dict, fitting: str | None, rules_glucose: dict) -> tuple[str, float | None]:
    """The glucose row to judge by and its lead (None: eat first): the row the meal's start was marked
    with, else `fitting`, the one that fit at the bolus by the G7 (a bolus of the first panel, one check for all)."""
    lead = shown["leadMin"]
    row = shown.get("glucose") or fitting
    if row is None:
        return ("unbekannt", lead)
    return (row_label(row, rules_glucose), row_lead(row, lead, shown.get("extendedMin", 0), rules_glucose))


@dataclass
class Followed:
    lead_min: float | None  # actual lead (only with the check and a trusted clock)
    lead_ok: bool | None
    split_ok: bool
    cancelled: bool
    # The marked glucose row against the G7 at the bolus: False = another row fit (None: nothing to compare).
    row_fits: bool | None = None

    @property
    def followed(self) -> bool:
        return self.split_ok and self.lead_ok is not False


def judge(
    meal: Meal,
    bolus: Bolus,
    metrics: Metrics | None,
    clock_ok: bool,
    rules_glucose: dict,
    cgm: list[Cgm],
    suggested: str | None = None,
) -> Followed:
    """`suggested`: the row the app's code gives for the bolus, under rules that suggest one."""
    shown = meal.shown or {}
    if "vorwahl" in rules_glucose:
        fitting = suggested
    else:
        fitting = glucose_row(metrics.start_mmol, metrics.start_rate, rules_glucose) if metrics else None
    lead = None
    lead_ok = None
    row_fits = None
    if shown.get("glucose") and fitting is not None:
        row_fits = shown["glucose"] == fitting
    if meal.confirmed_at is not None and clock_ok:
        lead = (meal.confirmed_at - bolus.at) / MIN
        _, want = expected_lead(shown, fitting, rules_glucose)
        if want is None:
            lead_ok = lead <= LEAD_TOLERANCE_MIN
        elif want < shown["leadMin"]:
            lead_ok = lead <= want + LEAD_TOLERANCE_MIN  # "höchstens"
        else:
            lead_ok = abs(lead - want) <= LEAD_TOLERANCE_MIN
    if shown.get("extendedMin", 0) > 0:
        split_ok = (
            bolus.extended
            and abs(bolus.now_pct - shown["nowPct"]) <= NOW_PCT_TOLERANCE
            and abs(bolus.duration_min - shown["extendedMin"]) <= DURATION_TOLERANCE_MIN
        )
        if bolus.extended_cancelled:
            # The panel says to cancel when glucose falls during the extension.
            during = [c for c in cgm if bolus.at <= c.at <= bolus.at + bolus.duration_min * MIN]
            fell = len(during) >= 2 and during[-1].mgdl < during[0].mgdl
            split_ok = split_ok and fell
    else:
        split_ok = not bolus.extended
    return Followed(lead, lead_ok, split_ok, bolus.extended_cancelled, row_fits)


# ---------- confounders ----------


def confounders(
    meal: Meal, bolus: Bolus, all_meals: list[Meal], boluses: list[Bolus], trainings: list[float]
) -> list[str]:
    """Training logged 0 to 5 h after, a correction in the 2 h before, another meal in the 3 h after."""
    marks = []
    if any(bolus.at <= t <= bolus.at + 5 * HOUR for t in trainings):
        marks.append("Training")
    if any(
        bolus.at - 2 * HOUR <= b.at < bolus.at and (b.automatic or b.correction_u > 0) and b.id != bolus.id
        for b in boluses
    ):
        marks.append("Korrektur davor")
    later_meal = any(bolus.at < m.anchor <= bolus.at + 3 * HOUR for m in all_meals if m.id != meal.id)
    later_bolus = any(
        bolus.at < b.at <= bolus.at + 3 * HOUR and b.carbs > 0 and not b.automatic and b.id != bolus.id for b in boluses
    )
    if later_meal or later_bolus:
        marks.append("weitere Mahlzeit")
    return marks


# ---------- rows of the report ----------


@dataclass
class Evaluated:
    meal: Meal
    match: Match
    clock_ok: bool = True
    metrics: Metrics | None = None
    judged: Followed | None = None
    marked_row: str | None = None  # the glucose row the start was marked with, as the panel named it
    marks: list[str] = field(default_factory=list)


def evaluate(
    meals: list[Meal],
    boluses: list[Bolus],
    cgm: list[Cgm],
    basal: list[Basal],
    clock_changes: list[ClockChange],
    trainings: list[float],
    rules_glucose: dict[int, dict],
    start: float,
    end: float,
    suggested: dict[str, str | None] | None = None,
) -> tuple[list[Evaluated], ClockCheck]:
    """`suggested`: the answers to `preselect_queries` by meal id."""
    matches = match_meals(meals, boluses)
    leads = [
        (m.confirmed_at, (m.confirmed_at - matches[m.id].bolus.at) / MIN)
        for m in meals
        if m.confirmed_at is not None and matches[m.id].status == "matched"
    ]
    clocks = check_clocks(clock_changes, leads, start, end)
    out = []
    for meal in meals:
        ev = Evaluated(meal, matches[meal.id])
        bolus = ev.match.bolus
        rules = rules_glucose.get((meal.shown or {}).get("rules", 1), rules_glucose[1])
        if (meal.shown or {}).get("glucose"):
            ev.marked_row = row_label(meal.shown["glucose"], rules)
        if bolus is not None:
            ev.clock_ok = not clocks.is_suspect(bolus.at) and not (
                meal.confirmed_at is not None and clocks.is_suspect(meal.confirmed_at)
            )
            ev.metrics = glucose_metrics(bolus.at, cgm, boluses, basal)
            ev.judged = judge(meal, bolus, ev.metrics, ev.clock_ok, rules, cgm, (suggested or {}).get(meal.id))
            ev.marks = confounders(meal, bolus, meals, boluses, trainings)
        out.append(ev)
    return out, clocks


@dataclass
class Row:
    kind: str
    rules: int
    followed: bool
    n: int
    too_few: bool
    lead_median: float | None = None
    early_low_pct: float | None = None
    late_low_pct: float | None = None
    peak_rise_median: float | None = None
    late_high_pct: float | None = None
    tir_mean: float | None = None
    auto_insulin_mean: float | None = None


def pct(flags: list[bool]) -> float | None:
    return 100 * sum(flags) / len(flags) if flags else None


def table(evaluated: list[Evaluated], with_marks: bool) -> list[Row]:
    """One row per class, rule version and followed or not; meals with confounders only when asked."""
    groups: dict[tuple[str, int, bool], list[Evaluated]] = {}
    for ev in evaluated:
        if ev.judged is None or bool(ev.marks) != with_marks:
            continue
        shown = ev.meal.shown or {}
        key = (shown.get("kind", "?"), shown.get("rules", 1), ev.judged.followed)
        groups.setdefault(key, []).append(ev)
    rows = []
    for (kind, rules, followed), evs in sorted(
        groups.items(),
        key=lambda kv: (kv[0][1], KIND_ORDER.index(kv[0][0]) if kv[0][0] in KIND_ORDER else 9, not kv[0][2]),
    ):
        row = Row(kind, rules, followed, len(evs), len(evs) < TOO_FEW)
        leads = [e.judged.lead_min for e in evs if e.judged.lead_min is not None]
        row.lead_median = statistics.median(leads) if leads else None
        if not row.too_few:
            ms = [e.metrics for e in evs if e.metrics]
            row.early_low_pct = pct([m.early_low for m in ms])
            row.late_low_pct = pct([m.late_low for m in ms])
            rises = [m.peak_rise_mmol for m in ms if m.peak_rise_mmol is not None]
            row.peak_rise_median = statistics.median(rises) if rises else None
            row.late_high_pct = pct([m.late_high for m in ms])
            row.tir_mean = statistics.fmean([m.tir_pct for m in ms]) if ms else None
            row.auto_insulin_mean = statistics.fmean([m.auto_insulin_u for m in ms]) if ms else None
        rows.append(row)
    return rows


KIND_ORDER = ["pizza", "fatty", "protein", "fast", "slow", "normal"]
KIND_LABEL = {
    "pizza": "Pizza-Typ",
    "fatty": "Fettig oder eiweißreich",
    "protein": "Eiweißreich",
    "fast": "Schnell",
    "slow": "Langsam",
    "normal": "Normal",
}


def hints(rows: list[Row]) -> list[str]:
    """Patterns, never doses (table "Vom Muster zur Regeländerung" of the evaluation doc)."""
    out = []
    followed = [r for r in rows if r.followed and not r.too_few]
    for r in followed:
        label = f"{KIND_LABEL.get(r.kind, r.kind)} (v{r.rules})"
        if r.early_low_pct is not None and r.early_low_pct >= 20:
            out.append(
                f"{label}: frühe Unterzucker gehäuft ({r.early_low_pct:.0f} %). Muster: mehr verzögern oder weniger Vorlauf."
            )
        if r.peak_rise_median is not None and r.peak_rise_median >= 3:
            out.append(
                f"{label}: hohe Spitze in der ersten Stunde (Median +{r.peak_rise_median:.1f} mmol/l). Muster: mehr sofort oder mehr Vorlauf, nie über 15 Min."
            )
        if r.late_high_pct is not None and r.late_high_pct >= 30 and (r.auto_insulin_mean or 0) >= 1:
            out.append(
                f"{label}: später Anstieg ({r.late_high_pct:.0f} %) mit viel automatischem Insulin. Muster: längere Verzögerung."
            )
    late_lows = [r for r in followed if r.late_low_pct is not None and r.late_low_pct >= 20]
    if followed and len(late_lows) == len(followed):
        out.append(
            "Späte Unterzucker in allen Klassen: eher der Kohlenhydratfaktor der Pumpe, Thema für das Diabetes-Team."
        )
    return out
