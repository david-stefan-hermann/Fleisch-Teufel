"""Matching, clock check and metrics on invented series (times in epoch seconds, glucose in mg/dl)."""

import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from analysis import (
    HOUR,
    MIN,
    TOO_FEW,
    Basal,
    Bolus,
    Cgm,
    ClockChange,
    Meal,
    automatic_insulin,
    check_clocks,
    dst_changes,
    evaluate,
    glucose_metrics,
    glucose_row,
    hints,
    judge,
    match_meals,
    preselect_queries,
    row_label,
    row_lead,
    table,
)
from render import render
from report import glucose_rules, suggested_rows

TZ = ZoneInfo("Europe/Berlin")
T0 = datetime(2026, 12, 10, 12, 0, tzinfo=TZ).timestamp()
RULES = {1: {"lowMmol": 3.9, "steadyFromMmol": 5.6, "cappedLeadMin": 5}}
RULES_V6 = {"lowMmol": 4.3, "steadyFromMmol": 5.6, "cappedLeadMin": 5, "highFromMmol": 8, "highLeadMin": 15}
FATTY = {
    "rules": 1,
    "kind": "fatty",
    "drink": False,
    "carbsG": 65,
    "fatG": 36,
    "proteinG": 35,
    "leadMin": 0,
    "nowPct": 70,
    "extendedMin": 120,
}
NORMAL = {
    "rules": 1,
    "kind": "normal",
    "drink": False,
    "carbsG": 40,
    "fatG": 10,
    "proteinG": 15,
    "leadMin": 10,
    "nowPct": 100,
    "extendedMin": 0,
}


def meal(id="m1", at=T0, advice=NORMAL, confirmed=None):
    frozen = {**advice, "confirmedAt": int(confirmed * 1000)} if confirmed is not None else None
    return Meal(id=id, date="2026-12-10", name="Mittagessen", eaten_at=at, advice=advice, frozen=frozen)


def flat(start, mgdl=120.0, hours=5.5, step=5 * MIN, rate=0.0):
    return [Cgm(at=start + i * step, mgdl=mgdl, rate=rate) for i in range(int(hours * HOUR / step))]


class TestMatching:
    def test_one_fitting_bolus_is_matched(self):
        b = Bolus(id=1, at=T0 - 10 * MIN, carbs=42)
        assert match_meals([meal()], [b])["m1"].bolus is b

    def test_no_meal_bolus_in_the_window(self):
        far = Bolus(id=1, at=T0 - 3 * HOUR, carbs=40)
        auto = Bolus(id=2, at=T0, carbs=0, automatic=True)
        assert match_meals([meal()], [far, auto])["m1"].status == "no_bolus"

    def test_window_is_two_hours_before_to_one_after(self):
        before = Bolus(id=1, at=T0 - 2 * HOUR, carbs=40)
        assert match_meals([meal()], [before])["m1"].status == "matched"
        after = Bolus(id=2, at=T0 + HOUR + 1, carbs=40)
        assert match_meals([meal()], [after])["m1"].status == "no_bolus"

    def test_carbs_must_fit(self):
        assert match_meals([meal()], [Bolus(id=1, at=T0, carbs=80)])["m1"].status == "carbs_off"
        # 15 g is the floor of the tolerance for small meals.
        assert match_meals([meal()], [Bolus(id=1, at=T0, carbs=55)])["m1"].status == "matched"

    def test_two_fitting_boluses_are_ambiguous(self):
        bs = [Bolus(id=1, at=T0 - 20 * MIN, carbs=40), Bolus(id=2, at=T0 + 5 * MIN, carbs=38)]
        assert match_meals([meal()], bs)["m1"].status == "ambiguous"

    def test_a_bolus_nearer_to_another_meal_is_not_this_ones(self):
        snack = meal("m2", at=T0 + 50 * MIN)
        b = Bolus(id=1, at=T0 + 45 * MIN, carbs=40)
        result = match_meals([meal(), snack], [b])
        assert result["m1"].status == "ambiguous"
        assert result["m2"].bolus is b

    def test_the_check_is_the_anchor(self):
        m = meal(at=T0 - 3 * HOUR, confirmed=T0)
        assert match_meals([m], [Bolus(id=1, at=T0 - 5 * MIN, carbs=40)])["m1"].status == "matched"


class TestClocks:
    def test_dst_changes_of_berlin(self):
        start = datetime(2027, 3, 1, tzinfo=TZ).timestamp()
        end = datetime(2027, 11, 30, tzinfo=TZ).timestamp()
        got = [datetime.fromtimestamp(t, TZ).strftime("%d.%m.%Y %H:%M") for t in dst_changes(start, end)]
        assert got == ["28.03.2027 03:00", "31.10.2027 02:00"]

    def test_a_summer_time_change_without_pump_change_is_suspect_until_the_pump_is_set(self):
        start = datetime(2027, 3, 20, tzinfo=TZ).timestamp()
        end = datetime(2027, 4, 10, tzinfo=TZ).timestamp()
        set_at = datetime(2027, 3, 30, 9, 0, tzinfo=TZ).timestamp()
        check = check_clocks([ClockChange(at=set_at, kind="time", before="08:00", after="09:00")], [], start, end)
        assert check.is_suspect(datetime(2027, 3, 29, 12, 0, tzinfo=TZ).timestamp())
        assert not check.is_suspect(datetime(2027, 3, 31, 12, 0, tzinfo=TZ).timestamp())
        assert not check.is_suspect(datetime(2027, 3, 27, 12, 0, tzinfo=TZ).timestamp())

    def test_a_run_of_meals_60_minutes_off_is_found_and_left_out(self):
        days = [T0 + d * 24 * HOUR for d in range(20)]
        leads = [(t, 8.0) for t in days[:12]] + [(t, 68.0) for t in days[12:]]
        check = check_clocks([], leads, T0 - HOUR, days[-1] + HOUR)
        assert check.is_suspect(days[15])
        assert not check.is_suspect(days[3])

    def test_steady_leads_are_not_suspect(self):
        leads = [(T0 + d * 24 * HOUR, 8.0 + (d % 3)) for d in range(20)]
        assert check_clocks([], leads, T0, T0 + 21 * 24 * HOUR).suspect == []


class TestMetrics:
    def test_low_just_before_two_hours_is_early_and_at_two_hours_late(self):
        cgm = flat(T0)
        for c in cgm:
            if c.at == T0 + 2 * HOUR - 5 * MIN:
                c.mgdl = 65
        m = glucose_metrics(T0, cgm, [], [])
        assert m.early_low and not m.late_low
        for c in cgm:
            c.mgdl = 120
            if c.at == T0 + 2 * HOUR:
                c.mgdl = 65
        m = glucose_metrics(T0, cgm, [], [])
        assert m.late_low and not m.early_low

    def test_more_than_20_percent_missing_gives_no_metrics(self):
        cgm = [c for i, c in enumerate(flat(T0)) if i % 4 != 0]  # 25 % missing
        assert glucose_metrics(T0, cgm, [], []) is None
        cgm = [c for i, c in enumerate(flat(T0)) if i % 10 != 0]  # 10 % missing
        assert glucose_metrics(T0, cgm, [], []) is not None

    def test_peak_late_high_and_time_in_range(self):
        cgm = flat(T0, mgdl=108)
        for c in cgm:
            if T0 + 30 * MIN <= c.at < T0 + 45 * MIN:
                c.mgdl = 162  # +3 mmol/l in the first hour
            if c.at >= T0 + 4 * HOUR:
                c.mgdl = 200  # above 10 mmol/l
        m = glucose_metrics(T0, cgm, [], [])
        assert round(m.start_mmol, 1) == 6.0
        assert round(m.peak_rise_mmol, 1) == 3.0
        assert m.late_high
        assert round(m.tir_pct) == 80

    def test_automatic_insulin_counts_auto_boluses_and_basal_above_profile(self):
        boluses = [Bolus(id=1, at=T0 + HOUR, automatic=True, delivered_u=0.5), Bolus(id=2, at=T0, delivered_u=6)]
        basal = [
            Basal(at=T0 - HOUR, rate_u_h=0.8, profile_u_h=0.8),
            Basal(at=T0 + HOUR, rate_u_h=1.8, profile_u_h=0.8),  # +1 U/h for 2 h
            Basal(at=T0 + 3 * HOUR, rate_u_h=0.0, profile_u_h=0.8),  # below the profile: not counted
        ]
        assert round(automatic_insulin(T0, T0 + 5 * HOUR, boluses, basal), 2) == 2.5


class TestFollowed:
    def test_lead_is_check_minus_pump_and_the_glucose_row_counts(self):
        m = meal(confirmed=T0)
        b = Bolus(id=1, at=T0 - 10 * MIN, carbs=40)
        steady = glucose_metrics(b.at, flat(b.at - HOUR, mgdl=130), [], [])
        j = judge(m, b, steady, True, RULES[1], [])
        assert j.lead_min == 10 and j.lead_ok and j.followed
        # At 5,0 mmol/l only "höchstens 5 Min." was right (plus the 5 min tolerance).
        early = Bolus(id=2, at=T0 - 15 * MIN, carbs=40)
        at_five = glucose_metrics(early.at, flat(early.at - HOUR, mgdl=90), [], [])
        assert judge(m, early, at_five, True, RULES[1], []).lead_ok is False
        at_five_ok = glucose_metrics(b.at, flat(b.at - HOUR, mgdl=90), [], [])
        assert judge(m, b, at_five_ok, True, RULES[1], []).lead_ok is True

    def test_the_marked_row_counts_and_is_checked_against_the_g7(self):
        # Marked "3,9 bis 5,6 oder fallend": at most 5 min, whatever the G7 said.
        m = meal(advice={**NORMAL, "glucose": "falling"}, confirmed=T0)
        b = Bolus(id=1, at=T0 - 15 * MIN, carbs=40)
        steady = glucose_metrics(b.at, flat(b.at - HOUR, mgdl=130), [], [])
        j = judge(m, b, steady, True, RULES[1], [])
        assert j.lead_ok is False and j.row_fits is False
        on_time = Bolus(id=2, at=T0 - 4 * MIN, carbs=40)
        at_five = glucose_metrics(on_time.at, flat(on_time.at - HOUR, mgdl=90), [], [])
        j = judge(m, on_time, at_five, True, RULES[1], [])
        assert j.lead_ok and j.row_fits
        # Marked "unter 3,9": eat first, the check (first bite) comes before the bolus.
        low = meal(advice={**NORMAL, "glucose": "low"}, confirmed=T0)
        after = Bolus(id=3, at=T0 + 10 * MIN, carbs=40)
        assert judge(low, after, None, True, RULES[1], []).lead_ok
        assert judge(low, after, None, True, RULES[1], []).row_fits is None

    def test_the_high_row_of_version_6(self):
        b = Bolus(id=1, at=T0 - 15 * MIN, carbs=40)

        def at(mgdl, rate=0.0):
            return glucose_metrics(b.at, flat(b.at - HOUR, mgdl=mgdl, rate=rate), [], [])

        high = meal(advice={**NORMAL, "rules": 6, "glucose": "high"}, confirmed=T0)
        j = judge(high, b, at(180), True, RULES_V6, [])
        assert j.lead_ok and j.row_fits
        late = Bolus(id=2, at=T0 - 8 * MIN, carbs=40)
        assert judge(high, late, None, True, RULES_V6, []).lead_ok is False
        # Falling or at most 8,0 mmol/l another row fits.
        assert judge(high, b, at(180, rate=-1.5), True, RULES_V6, []).row_fits is False
        assert judge(high, b, at(140), True, RULES_V6, []).row_fits is False
        # Without a marked row the G7 decides; a split bolus stays direct.
        assert judge(meal(advice={**NORMAL, "rules": 6}, confirmed=T0), b, at(180), True, RULES_V6, []).lead_ok
        split = meal(advice={**FATTY, "rules": 6, "glucose": "high"}, confirmed=T0)
        assert judge(split, b, None, True, RULES_V6, []).lead_ok is False
        assert judge(split, Bolus(id=3, at=T0, carbs=65), None, True, RULES_V6, []).lead_ok

    def test_older_rules_have_no_high_row(self):
        assert glucose_row(12.0, 0.0, RULES[1]) == "steady"
        assert glucose_row(12.0, 0.0, RULES_V6) == "high"
        assert row_lead("high", 10, 0, RULES[1]) == 10

    def test_the_rows_are_named_after_their_rules(self):
        rows = ("low", "falling", "steady")
        assert [row_label(r, RULES[1]) for r in rows] == ["unter 3,9", "3,9 bis 5,6 oder fallend", "über 5,6"]
        assert [row_label(r, RULES_V6) for r in (*rows, "high")] == [
            "unter 4,3",
            "4,3 bis 5,6 oder fallend",
            "5,6 bis 8,0",
            "über 8,0",
        ]
        assert row_label("high", RULES[1])

    def test_no_lead_without_the_check_or_with_a_suspect_clock(self):
        b = Bolus(id=1, at=T0 - 10 * MIN, carbs=40)
        assert judge(meal(), b, None, True, RULES[1], []).lead_min is None
        assert judge(meal(confirmed=T0), b, None, False, RULES[1], []).lead_min is None

    def test_split_within_tolerance(self):
        m = meal(advice=FATTY, confirmed=T0)
        ok = Bolus(id=1, at=T0, carbs=65, extended=True, now_pct=75, duration_min=150)
        assert judge(m, ok, None, True, RULES[1], []).split_ok
        not_extended = Bolus(id=2, at=T0, carbs=65)
        assert not judge(m, not_extended, None, True, RULES[1], []).split_ok

    def test_a_cancelled_extension_counts_as_followed_only_when_glucose_fell(self):
        m = meal(advice=FATTY, confirmed=T0)
        b = Bolus(id=1, at=T0, carbs=65, extended=True, now_pct=70, duration_min=120, extended_cancelled=True)
        falling = [Cgm(at=T0 + i * 5 * MIN, mgdl=150 - i * 2) for i in range(30)]
        assert judge(m, b, None, True, RULES[1], falling).split_ok
        assert not judge(m, b, None, True, RULES[1], flat(T0)).split_ok


class TestReport:
    def test_rows_below_ten_meals_say_too_few_and_marks_go_apart(self):
        meals, boluses, cgm = [], [], []
        for d in range(TOO_FEW + 2):
            t = T0 + d * 24 * HOUR
            meals.append(meal(f"m{d}", at=t, confirmed=t))
            boluses.append(Bolus(id=d, at=t - 10 * MIN, carbs=40))
            cgm += flat(t - HOUR, mgdl=130)
        trainings = [T0 + HOUR]  # the first meal gets a mark
        evaluated, clocks = evaluate(meals, boluses, cgm, [], [], trainings, RULES, T0 - HOUR, T0 + 20 * 24 * HOUR)
        rows = table(evaluated, with_marks=False)
        assert [(r.kind, r.followed, r.n, r.too_few) for r in rows] == [("normal", True, TOO_FEW + 1, False)]
        marked = table(evaluated, with_marks=True)
        assert [(r.n, r.too_few) for r in marked] == [(1, True)]
        assert rows[0].lead_median == 10
        assert hints(rows) == []
        text = render(evaluated, clocks, "2026-12-10", "2026-12-21", T0)
        assert "| Normal | v1 | ja | 11 | 10 Min. |" in text
        assert "zu wenig Daten" in text

    def test_the_marked_high_row_stands_in_the_appendix(self):
        m = meal(advice={**NORMAL, "rules": 6, "kind": "protein", "glucose": "high"}, confirmed=T0)
        rules = {**RULES, 6: RULES_V6}
        evaluated, clocks = evaluate([m], [], [], [], [], [], rules, T0 - HOUR, T0 + HOUR)
        text = render(evaluated, clocks, "2026-12-22", "2026-12-22", T0)
        assert "Zeile über 8,0" in text
        assert "| Eiweißreich v6 |" in text


class TestSuggestedRow:
    """From version 8 the app's own code names the row that fits (invented readings)."""

    RULES_V8 = {**RULES_V6, "vorwahl": {"vorausschau_unter": 3.9}}
    ALL = {**RULES, 6: RULES_V6, 8: RULES_V8}

    def falling(self, last=123.0, step=6.0):
        """Every 5 minutes, the last one a minute before T0."""
        return [Cgm(at=T0 - MIN - i * 5 * MIN, mgdl=last + i * step, rate=0.0) for i in range(5)]

    def bolus(self):
        return Bolus(id=1, at=T0, carbs=40)

    def test_only_meals_with_a_bolus_and_such_rules_are_asked(self):
        v8 = meal("v8", advice={**NORMAL, "rules": 8})
        cgm = [*self.falling(), Cgm(at=T0 + MIN, mgdl=60, rate=0.0)]
        assert preselect_queries([v8], match_meals([v8], []), cgm, self.ALL) == []
        old = meal("old", advice={**NORMAL, "rules": 6})
        assert preselect_queries([old], match_meals([old], [self.bolus()]), cgm, self.ALL) == []
        (query,) = preselect_queries([v8], match_meals([v8], [self.bolus()]), cgm, self.ALL)
        assert (query["id"], query["rules"], query["now"]) == ("v8", 8, T0 * 1000)
        # Nothing measured after the bolus counts.
        assert max(r["at"] for r in query["readings"]) == (T0 - MIN) * 1000

    def test_the_suggested_row_decides_and_older_rules_keep_theirs(self):
        # The pump's own rate says steady, the computed trend says falling: at most 5 minutes of lead.
        cgm = [*self.falling(), *flat(T0, 123)]
        for rules, row, ok in ((8, "falling", False), (8, "steady", True), (6, "falling", True)):
            m = meal(advice={**NORMAL, "rules": rules}, confirmed=T0 + 12 * MIN)
            evaluated, _ = evaluate(
                [m], [self.bolus()], cgm, [], [], [], self.ALL, T0 - HOUR, T0 + HOUR, {"m1": row}
            )
            assert evaluated[0].judged.lead_ok is ok, (rules, row)

    def test_a_tapped_row_is_compared_with_the_suggested_one(self):
        m = meal(advice={**NORMAL, "rules": 8, "glucose": "steady"}, confirmed=T0 + 10 * MIN)
        for row, fits in (("steady", True), ("low", False), (None, None)):
            judged = judge(m, self.bolus(), None, True, self.RULES_V8, [], row)
            assert judged.row_fits is fits

    def test_the_low_row_is_named_as_the_panel_does(self):
        assert row_label("low", self.RULES_V8) == "unter 4,3 oder bald unter 3,9"
        assert row_label("low", RULES_V6) == "unter 4,3"

    def test_the_code_of_the_app_answers(self):
        rules = glucose_rules()
        assert "vorwahl" in rules[8] and "vorwahl" not in rules[7]
        queries = []
        for name, cgm in (("a", self.falling()), ("b", self.falling(step=0.0)), ("c", self.falling(92.0)), ("d", [])):
            m = meal(name, advice={**NORMAL, "rules": 8})
            queries += preselect_queries([m], match_meals([m], [self.bolus()]), cgm, rules)
        assert suggested_rows(queries) == {"a": "falling", "b": "steady", "c": "low", "d": None}
