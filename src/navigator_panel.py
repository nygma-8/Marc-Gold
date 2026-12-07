from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class NavigatorStep:
    step_number: int
    title: str
    goal: str
    command_or_action: str


@dataclass
class IndicatorGuide:
    name: str
    what_it_measures: str
    how_to_read: str
    watch_out_for: str


START_HERE_STEPS: list[NavigatorStep] = [
    NavigatorStep(
        step_number=1,
        title="Check the Active Digest & Regime",
        goal="Get the big-picture baseline for the current month/year before looking at individual charts.",
        command_or_action="Run: python -m src.minibot_digest --timeframe current",
    ),
    NavigatorStep(
        step_number=2,
        title="Check Rates & Dollar First (DFII10 & DXY)",
        goal="See whether real yields or the U.S. dollar are pressuring or supporting non-yielding gold.",
        command_or_action="Compare 10Y TIPS real yield direction (in bps) and DXY movement alongside spot gold.",
    ),
    NavigatorStep(
        step_number=3,
        title="Check Positioning & Monthly Catalysts",
        goal="See if futures positioning is crowded or light and log any new monthly macro print or headline.",
        command_or_action="Run: python -m src.monthly_cycle --list-active (or --log ... for new data)",
    ),
    NavigatorStep(
        step_number=4,
        title="Verify Before Sending Live Alerts",
        goal="Confirm dry-run output looks right before posting payloads to your webhook endpoint.",
        command_or_action="Run with --post-webhook only after ALERT_WEBHOOK_URL is set and verified.",
    ),
]


INDICATOR_GUIDES: list[IndicatorGuide] = [
    IndicatorGuide(
        name="10-Year TIPS Real Yield (DFII10)",
        what_it_measures="Yield above expected inflation (opportunity cost of holding non-yielding gold).",
        how_to_read="Rising real yields pressure gold; falling or capped real yields ease valuation drag.",
        watch_out_for="A spike in crude oil can push inflation expectations and yields around—watch actual yield direction.",
    ),
    IndicatorGuide(
        name="U.S. Dollar Index (DXY) & FX",
        what_it_measures="Strength of the U.S. dollar against major trading currencies.",
        how_to_read="Stronger DXY makes dollar-priced gold more expensive overseas; softer DXY supports bullion.",
        watch_out_for="Short-lived post-release spikes that fade before the session close.",
    ),
    IndicatorGuide(
        name="Macro Channel Regime",
        what_it_measures="Whether rates/USD or capped-yield safe-haven flows are leading.",
        how_to_read="RATES_HEADWIND = yields/USD dragging; SAFE_HAVEN_TAILWIND = easing yields/USD; MIXED_TUG_OF_WAR = two-way.",
        watch_out_for="Assuming geopolitical or energy news automatically lifts gold when yields or DXY are rising.",
    ),
    IndicatorGuide(
        name="CFTC COT Positioning (Managed Money)",
        what_it_measures="Net futures positioning (Longs minus Shorts) relative to Open Interest.",
        how_to_read="CROWDED_LONG = higher pullback/liquidation risk on hawkish news; LIGHT_OR_WASHED_OUT = room for squeeze if yields ease.",
        watch_out_for="Treating positioning alone as a timing signal without yield or price confirmation.",
    ),
    IndicatorGuide(
        name="Monthly Macro Releases (NFP, CPI, PCE, ISM, FOMC)",
        what_it_measures="Recurring monthly labor, inflation, growth, and central-bank signals.",
        how_to_read="Hotter inflation/stronger labor often keeps policy tighter; softer data or dovish guidance can ease rate drag.",
        watch_out_for="Reacting to headline numbers in isolation without checking revisions, wages, and yield reaction.",
    ),
]


def render_navigator_panel(section: str = "all") -> str:
    """Render a clean, beginner-friendly navigator panel for the app/digest."""
    mode = section.strip().lower()
    if mode not in ("all", "start", "indicators", "analysis"):
        raise ValueError(f"Unsupported navigator section '{section}'. Choose from: all, start, indicators, analysis.")

    lines: list[str] = ["=== GOLD MACRO MONITOR | NAVIGATOR PANEL ==="]

    if mode in ("all", "start"):
        lines.append("")
        lines.append("[1. WHERE TO START]")
        for step in START_HERE_STEPS:
            lines.append(f"  Step {step.step_number} — {step.title}: {step.goal}")
            lines.append(f"    -> {step.command_or_action}")

    if mode in ("all", "indicators"):
        lines.append("")
        lines.append("[2. HOW TO READ THE INDICATORS]")
        for ind in INDICATOR_GUIDES:
            lines.append(f"  * {ind.name}")
            lines.append(f"    Measures : {ind.what_it_measures}")
            lines.append(f"    How to read: {ind.how_to_read}")
            lines.append(f"    Watch out: {ind.watch_out_for}")

    if mode in ("all", "analysis"):
        lines.append("")
        lines.append("[3. HOW TO READ THE ANALYSIS]")
        lines.append("  * Start with the regime & channel before zooming into short-term noise.")
        lines.append("  * Weigh rates/USD against safe-haven and physical/ETF demand rather than single headlines.")
        lines.append("  * Treat signals as structured context—confirm price structure and risk rules before acting.")

    return "\n".join(lines)


def get_navigator_data() -> dict[str, Any]:
    """Return structured navigator data for UI or JSON payload rendering."""
    return {
        "start_steps": [vars(s) for s in START_HERE_STEPS],
        "indicators": [vars(i) for i in INDICATOR_GUIDES],
    }
