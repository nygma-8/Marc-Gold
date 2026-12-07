from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
from typing import Any

from src.config_loader import load_dotenv


RECURRING_MONTHLY_CATALYSTS: list[dict[str, str]] = [
    {
        "category": "Labor (JOLTS, ADP, Monthly NFP & Unemployment)",
        "cadence": "First week of every month (plus monthly JOLTS/ADP)",
        "gold_transmission": "Weak payrolls/wages ease Fed tightening pressure; strong hiring/wages lift real yields & DXY.",
    },
    {
        "category": "Inflation (Monthly CPI, PPI & Core PCE)",
        "cadence": "Mid-month (CPI/PPI) & late-month (Core PCE)",
        "gold_transmission": "Hot core/services prints keep the Fed hawkish; cooling inflation lets real yields & DXY ease.",
    },
    {
        "category": "Growth & Surveys (ISM Manufacturing/Services PMI, Retail Sales, GDP)",
        "cadence": "Monthly (first business days for ISM; mid/late month for Retail Sales & GDP)",
        "gold_transmission": "Rising ISM Prices Paid signals upstream inflation; slowing growth + sticky inflation creates stagflationary tension.",
    },
    {
        "category": "Federal Reserve Policy (Scheduled FOMC Decisions, SEP Dot Plots & Minutes)",
        "cadence": "8 scheduled meetings per year (~every 6 weeks) + inter-meeting Fed speak",
        "gold_transmission": "Forward rate path and 12–24 month dot-plot projections drive 2Y/10Y TIPS real yields and USD.",
    },
    {
        "category": "Positioning & Physical Flows (CFTC Disaggregated COT & Gold ETF Flows)",
        "cadence": "Weekly (Fridays 3:30 p.m. ET for COT) & monthly central-bank/WGC updates",
        "gold_transmission": "Crowded Managed Money net longs raise liquidation risk; light positioning + central bank buying cushions dips.",
    },
    {
        "category": "Unscheduled Shocks (Energy Chokepoints, Tariffs, Sovereign/Geopolitical News)",
        "cadence": "Continuous / event-driven any day of the month",
        "gold_transmission": "Bullish when real yields stay capped; headwind if oil spikes push inflation expectations and yields higher.",
    },
]


@dataclass
class MonthlyEventEvaluation:
    recorded_at_utc: str
    month_label: str
    event_category: str
    headline: str
    actual_vs_consensus: str
    real_yield_reaction_bps: float
    dxy_reaction: float
    policy_tilt: str        # "HAWKISH_PRESSURE" | "DOVISH_SUPPORT" | "STAGFLATION_MIXED" | "NEUTRAL"
    gold_implication: str
    source_url: str = ""


def evaluate_monthly_news(
    event_category: str,
    headline: str,
    actual_vs_consensus: str,
    real_yield_reaction_bps: float,
    dxy_reaction: float,
    source_url: str = "",
    as_of_utc: datetime | None = None,
) -> MonthlyEventEvaluation:
    """Evaluate any monthly macro release or breaking headline using actual yield/DXY reaction."""
    dt = as_of_utc or datetime.now(timezone.utc)
    month_label = dt.strftime("%B %Y")
    surprise = actual_vs_consensus.strip().lower()

    if real_yield_reaction_bps >= 4.0 or dxy_reaction >= 0.20:
        tilt = "HAWKISH_PRESSURE"
        implication = (
            f"[{month_label}] {event_category} ({surprise}) pushed real yields/DXY firmer; "
            "rates channel creates headwind for non-yielding gold."
        )
    elif real_yield_reaction_bps <= -4.0 and dxy_reaction <= -0.15:
        tilt = "DOVISH_SUPPORT"
        implication = (
            f"[{month_label}] {event_category} ({surprise}) eased real yields and DXY; "
            "lower opportunity cost supports XAU/USD."
        )
    elif "hot" in surprise or "shock" in surprise:
        tilt = "STAGFLATION_MIXED"
        implication = (
            f"[{month_label}] {event_category} ({surprise}) created two-way inflation vs. growth tension; "
            "confirm whether 10Y real yields stay capped before chasing."
        )
    else:
        tilt = "NEUTRAL"
        implication = (
            f"[{month_label}] {event_category} ({surprise}) produced muted yield/DXY follow-through; "
            "await session close confirmation."
        )

    return MonthlyEventEvaluation(
        recorded_at_utc=dt.isoformat(),
        month_label=month_label,
        event_category=event_category,
        headline=headline,
        actual_vs_consensus=actual_vs_consensus,
        real_yield_reaction_bps=round(float(real_yield_reaction_bps), 2),
        dxy_reaction=round(float(dxy_reaction), 3),
        policy_tilt=tilt,
        gold_implication=implication,
        source_url=source_url.strip(),
    )


def get_active_month_checklist(as_of_utc: datetime | None = None) -> dict[str, Any]:
    """Return an evergreen monthly checklist keyed to the current active month."""
    dt = as_of_utc or datetime.now(timezone.utc)
    return {
        "active_month": dt.strftime("%B %Y"),
        "recurring_catalysts": RECURRING_MONTHLY_CATALYSTS,
    }


def append_monthly_event(state_dir: str | Path, evaluation: MonthlyEventEvaluation) -> Path:
    """Atomically append an evaluated monthly event into STATE_DIR/monthly_events.json."""
    state_path = Path(state_dir)
    state_path.mkdir(parents=True, exist_ok=True)
    events_file = state_path / "monthly_events.json"

    existing: list[dict[str, Any]] = []
    if events_file.exists():
        try:
            loaded = json.loads(events_file.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                existing = loaded
        except (OSError, json.JSONDecodeError):
            existing = []

    existing.append(asdict(evaluation))
    tmp_file = state_path / "monthly_events.json.tmp"
    tmp_file.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    tmp_file.replace(events_file)
    return events_file


def main() -> int:
    load_dotenv()

    parser = argparse.ArgumentParser(description="Log or inspect evergreen monthly macro & gold triggers.")
    parser.add_argument("--log", action="store_true", help="Log a new monthly news/data event into monthly_events.json.")
    parser.add_argument("--category", default="Macro Release", help="Event category (e.g., NFP, CPI, Core PCE, ISM, FOMC, Geopolitics).")
    parser.add_argument("--headline", default="", help="Short description of the release or headline.")
    parser.add_argument("--surprise", default="inline", help="Actual vs. consensus label (e.g., 'weak miss', 'hot beat', 'shock').")
    parser.add_argument("--yield-bps", type=float, default=0.0, help="10Y TIPS real yield reaction in bps (e.g., -6.0 or +5.5).")
    parser.add_argument("--dxy-delta", type=float, default=0.0, help="DXY reaction in index points (e.g., -0.30 or +0.25).")
    parser.add_argument("--source-url", default="", help="Optional citation URL for the release or article.")
    parser.add_argument("--list-active", action="store_true", help="Print recurring catalysts and logged triggers for the active month.")
    args = parser.parse_args()

    state_dir = os.getenv("STATE_DIR", "state")

    if args.log:
        if not args.headline.strip():
            print("--headline is required when using --log.", file=sys.stderr)
            return 1
        ev = evaluate_monthly_news(
            event_category=args.category,
            headline=args.headline.strip(),
            actual_vs_consensus=args.surprise,
            real_yield_reaction_bps=args.yield_bps,
            dxy_reaction=args.dxy_delta,
            source_url=args.source_url,
        )
        out_path = append_monthly_event(state_dir, ev)
        print(f"Logged [{ev.policy_tilt}] to {out_path}:")
        print(f"  {ev.gold_implication}")
        return 0

    checklist = get_active_month_checklist()
    print(f"Active Month: {checklist['active_month']}")
    for item in checklist["recurring_catalysts"]:
        print(f"  - {item['category']} ({item['cadence']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
