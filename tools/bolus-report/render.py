"""The Markdown report (German, like the app). Patterns only, never doses."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from analysis import KIND_LABEL, ROW_LABEL, ClockCheck, Evaluated, Row, hints, table

TZ = ZoneInfo("Europe/Berlin")


def _dt(t: float) -> str:
    return datetime.fromtimestamp(t, TZ).strftime("%d.%m.%Y %H:%M")


def _n(v: float | None, digits: int = 0, suffix: str = "") -> str:
    if v is None:
        return "-"
    s = f"{v:.{digits}f}".replace(".", ",")
    return f"{s}{suffix}"


def _short(advice: dict | None) -> str:
    if not advice:
        return "-"
    lead = "direkt" if advice["leadMin"] == 0 else f"{advice['leadMin']} Min."
    split = (
        f"{advice['nowPct']}/{100 - advice['nowPct']} über {advice['extendedMin']} Min."
        if advice["extendedMin"] > 0
        else "sofort"
    )
    return f"{advice['carbsG']} g KH, {lead}, {split}"


def _table(rows: list[Row]) -> list[str]:
    if not rows:
        return ["Keine Mahlzeiten.", ""]
    out = [
        "| Klasse | Regeln | befolgt | Anzahl | Vorlauf (Median) | früher Unterzucker | später Unterzucker | Spitze 1. Std. (Median) | später Anstieg | Zeit im Ziel | autom. Insulin |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for r in rows:
        head = f"| {KIND_LABEL.get(r.kind, r.kind)} | v{r.rules} | {'ja' if r.followed else 'nein'} | {r.n} | {_n(r.lead_median, 0, ' Min.')} |"
        if r.too_few:
            out.append(head + " zu wenig Daten | | | | | |")
        else:
            out.append(
                head
                + f" {_n(r.early_low_pct, 0, ' %')} | {_n(r.late_low_pct, 0, ' %')} | {_n(r.peak_rise_median, 1, ' mmol/l')}"
                + f" | {_n(r.late_high_pct, 0, ' %')} | {_n(r.tir_mean, 0, ' %')} | {_n(r.auto_insulin_mean, 1, ' E')} |"
            )
    return out + [""]


def render(evaluated: list[Evaluated], clocks: ClockCheck, since: str, until: str, created: float) -> str:
    count = lambda pred: sum(1 for e in evaluated if pred(e))
    lines = [
        f"# Bolus-Auswertung {since} bis {until}",
        "",
        f"Erstellt {_dt(created)}. Muster im eigenen Verlauf, keine Dosis; Regeländerungen über Zeitpunkt und Aufteilung hinaus gehören zum Diabetes-Team.",
        "",
        "## Überblick",
        "",
        f"- Tagesmahlzeiten mit Empfehlung: {len(evaluated)}, davon mit Haken: {count(lambda e: e.meal.confirmed_at is not None)}",
        (
            f"- Zugeordnet: {count(lambda e: e.match.status == 'matched')}, ohne Bolus: {count(lambda e: e.match.status == 'no_bolus')}, "
            f"nicht eindeutig: {count(lambda e: e.match.status == 'ambiguous')}, Kohlenhydrate passen nicht: {count(lambda e: e.match.status == 'carbs_off')}"
        ),
        f"- Vorlauf wegen Uhrzeit ausgelassen: {count(lambda e: e.match.bolus is not None and e.meal.confirmed_at is not None and not e.clock_ok)}",
        f"- Ohne Zuckerkennzahlen (Lücken im G7): {count(lambda e: e.match.bolus is not None and e.metrics is None)}",
        f"- Mit Störfaktor: {count(lambda e: bool(e.marks))}",
        f"- Verzögerung abgebrochen: {count(lambda e: e.judged is not None and e.judged.cancelled)}",
        "",
        "## Uhrenprüfung",
        "",
    ]
    if clocks.changes:
        lines += ["Uhrzeit- und Datumsänderungen an der Pumpe:", ""]
        lines += [
            f"- {_dt(c.at)}: {'Uhrzeit' if c.kind == 'time' else 'Datum'} {c.before} → {c.after}"
            for c in clocks.changes
        ]
        lines.append("")
    else:
        lines += ["Keine Uhrzeit- oder Datumsänderung an der Pumpe im Zeitraum.", ""]
    if clocks.suspect:
        lines += ["Verdächtige Zeiträume (Vorlauf dort ausgelassen, nie umgerechnet):", ""]
        lines += [f"- {_dt(a)} bis {_dt(b)}: {why}" for a, b, why in clocks.suspect]
    else:
        lines.append("Kein verdächtiger Zeitraum.")
    lines += ["", "## Je Klasse und Regelversion (ohne Störfaktor)", ""]
    rows = table(evaluated, with_marks=False)
    lines += _table(rows)
    lines += ["## Mahlzeiten mit Störfaktor (nur zum Vergleich)", ""]
    lines += _table(table(evaluated, with_marks=True))
    lines += ["## Hinweise", ""]
    found = hints(rows)
    lines += [f"- {h}" for h in found] if found else ["Keine Auffälligkeit in Klassen mit genug Daten."]
    lines += [
        "",
        "## Anhang: alle Mahlzeiten",
        "",
        "| Datum | Mahlzeit | Klasse | Empfehlung | Ist (Pumpe) | Vorlauf | Start | früh < 3,9 | spät < 3,9 | spät > 10 | im Ziel | Markierungen |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for e in sorted(evaluated, key=lambda e: e.meal.anchor):
        shown = e.meal.shown or {}
        b = e.match.bolus
        ist = (
            f"{b.carbs:.0f} g KH, "
            + (f"{b.now_pct}/{100 - b.now_pct} über {b.duration_min} Min." if b.extended else "sofort")
            + (", abgebrochen" if b.extended_cancelled else "")
            if b
            else {"no_bolus": "ohne Bolus", "ambiguous": "nicht eindeutig", "carbs_off": "KH passen nicht"}[
                e.match.status
            ]
        )
        m = e.metrics
        flags = list(e.marks)
        if e.meal.confirmed_at is None:
            flags.append("ohne Haken")
        if b and not e.clock_ok:
            flags.append("Uhr verdächtig")
        if shown.get("glucose"):
            flags.append(f"Zeile {ROW_LABEL[shown['glucose']]}")
        if e.judged and e.judged.row_fits is False:
            flags.append("Zeile passt nicht zum G7")
        if e.judged:
            flags.append("befolgt" if e.judged.followed else "nicht befolgt")
        yes = lambda v: "ja" if v else "nein"
        lines.append(
            f"| {_dt(e.meal.anchor)} | {e.meal.name} | {KIND_LABEL.get(shown.get('kind', ''), '-')} v{shown.get('rules', '-')} | {_short(shown)} | {ist}"
            f" | {_n(e.judged.lead_min if e.judged else None, 0, ' Min.')} | {_n(m.start_mmol if m else None, 1)}"
            f" | {yes(m.early_low) if m else '-'} | {yes(m.late_low) if m else '-'} | {yes(m.late_high) if m else '-'}"
            f" | {_n(m.tir_pct if m else None, 0, ' %')} | {', '.join(flags)} |"
        )
    return "\n".join(lines) + "\n"
