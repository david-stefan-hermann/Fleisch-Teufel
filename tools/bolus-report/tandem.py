"""Tandem Source over tconnectsync (as in ~/tandem-spike/probe.py): pump events of a period as the plain
data of analysis.py. Only this module imports tconnectsync."""

from __future__ import annotations

import arrow
from analysis import Basal, Bolus, Cgm, ClockChange

TZ = "Europe/Berlin"


def fetch_events(email: str, password: str, serial: str, start: str, end: str) -> list:
    """All pump events from day `start` to day `end` (ISO dates, pump time)."""
    from tconnectsync.api.tandemsource import TandemSourceApi

    api = TandemSourceApi(email, password, "EU")
    pumps = api.get_pumper().get("pumps", [])
    pump = next((p for p in pumps if str(p.get("serialNumber")) == serial), None)
    if not pump:
        raise SystemExit("Pumpe mit der Seriennummer aus ~/.env nicht im Konto gefunden.")
    return list(api.pump_events(pump["assignmentId"], start, end))


def _ts(event) -> float:
    return event.eventTimestamp.timestamp()


def convert(events: list) -> tuple[list[Bolus], list[Cgm], list[Basal], list[ClockChange]]:
    from tconnectsync.eventparser import events as E
    from tconnectsync.eventparser.raw_event import TANDEM_EPOCH
    from tconnectsync.sync.tandemsource.process_cgm_reading import determine_glucose_value

    boluses: dict[int, Bolus] = {}

    def bolus(event) -> Bolus:
        b = boluses.get(event.bolusId)
        if b is None:
            b = boluses[event.bolusId] = Bolus(id=event.bolusId, at=_ts(event))
        return b

    cgm: list[Cgm] = []
    basal: list[Basal] = []
    clocks: list[ClockChange] = []
    for e in events:
        if isinstance(e, E.LidBolusRequestedMsg1):
            b = bolus(e)
            b.at = _ts(e)
            b.carbs = float(e.carbAmount or 0)
            if e.bolusType == E.LidBolusRequestedMsg1.BolustypeEnum.AutomaticCorrection:
                b.automatic = True
        elif isinstance(e, E.LidBolusRequestedMsg2):
            b = bolus(e)
            opt = e.options
            if opt == E.LidBolusRequestedMsg2.OptionsEnum.AutomaticBolus:
                b.automatic = True
            if opt in (
                E.LidBolusRequestedMsg2.OptionsEnum.ExtendedBolus,
                E.LidBolusRequestedMsg2.OptionsEnum.BleExtendedBolus,
            ):
                b.extended = True
                b.now_pct = int(e.standardPercent)
                b.duration_min = int(e.duration)
        elif isinstance(e, E.LidBolusRequestedMsg3):
            bolus(e).correction_u = float(e.correctionBolusSize or 0)
        elif isinstance(e, E.LidBolusDelivery):
            b = bolus(e)
            if e.bolusSourceRaw == 7:  # Algorithm (Control-IQ)
                b.automatic = True
        elif isinstance(e, E.LidBolusCompleted):
            bolus(e).delivered_u += float(e.insulinDelivered or 0)
        elif isinstance(e, E.LidBolexCompleted):
            b = bolus(e)
            b.delivered_u += float(e.insulinDelivered or 0)
            if e.completionStatus != E.LidBolexCompleted.CompletionstatusEnum.Completed:
                b.extended_cancelled = True
        elif isinstance(e, E.LidCgmDataG7):
            if e.glucoseValueStatus == E.LidCgmDataG7.GlucosevaluestatusEnum.DoNotShow:
                continue
            at = arrow.get(TANDEM_EPOCH + e.egvTimeStamp, tzinfo="UTC").replace(tzinfo=TZ).timestamp()
            cgm.append(Cgm(at=at, mgdl=float(determine_glucose_value(e)), rate=float(e.rate)))
        elif isinstance(e, E.LidBasalDelivery):
            basal.append(Basal(at=_ts(e), rate_u_h=e.commandedRate / 1000, profile_u_h=e.profileBasalRate / 1000))
        elif isinstance(e, E.LidTimeChanged):
            clocks.append(ClockChange(at=_ts(e), kind="time", before=str(e.timePrior), after=str(e.timeAfter)))
        elif isinstance(e, E.LidDateChanged):
            clocks.append(ClockChange(at=_ts(e), kind="date", before=str(e.datePrior), after=str(e.dateAfter)))
    # Readings come twice (backfill): one per time.
    unique = {round(c.at): c for c in cgm}
    return (
        sorted(boluses.values(), key=lambda b: b.at),
        sorted(unique.values(), key=lambda c: c.at),
        sorted(basal, key=lambda b: b.at),
        clocks,
    )
