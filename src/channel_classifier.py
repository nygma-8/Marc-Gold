from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class ChannelClassification:
    regime: str          # "RATES_HEADWIND" | "SAFE_HAVEN_TAILWIND" | "MIXED_TUG_OF_WAR"
    gold_bias: str       # "Bearish Pressure" | "Bullish Support" | "Two-Way / Selective"
    summary: str
    yield_delta_bps: float
    dxy_delta: float


def classify_macro_channel(
    prev_real_yield_pct: float,
    curr_real_yield_pct: float,
    prev_dxy: float,
    curr_dxy: float,
    prev_brent: float | None = None,
    curr_brent: float | None = None,
    yield_threshold_bps: float = 5.0,
    dxy_threshold: float = 0.25,
) -> ChannelClassification:
    """Classify whether rates/USD or capped-yield safe-haven dynamics are leading."""
    yield_delta_bps = round((curr_real_yield_pct - prev_real_yield_pct) * 100.0, 2)
    dxy_delta = round(curr_dxy - prev_dxy, 3)

    brent_spiked = False
    if prev_brent is not None and curr_brent is not None and prev_brent > 0:
        brent_spiked = ((curr_brent - prev_brent) / prev_brent) * 100.0 >= 1.5

    rates_rising = yield_delta_bps >= yield_threshold_bps or dxy_delta >= dxy_threshold
    rates_easing = yield_delta_bps <= -yield_threshold_bps and dxy_delta <= -dxy_threshold

    if rates_rising and brent_spiked:
        return ChannelClassification(
            regime="RATES_HEADWIND",
            gold_bias="Bearish Pressure",
            summary="Energy/geopolitical move coincided with rising real yields or DXY; rates channel overriding safe-haven bid.",
            yield_delta_bps=yield_delta_bps,
            dxy_delta=dxy_delta,
        )

    if rates_rising:
        return ChannelClassification(
            regime="RATES_HEADWIND",
            gold_bias="Bearish Pressure",
            summary="Higher real yields or firmer DXY raised opportunity cost for non-yielding gold.",
            yield_delta_bps=yield_delta_bps,
            dxy_delta=dxy_delta,
        )

    if rates_easing:
        return ChannelClassification(
            regime="SAFE_HAVEN_TAILWIND",
            gold_bias="Bullish Support",
            summary="Real yields eased alongside a softer DXY, reducing rate drag and supporting gold.",
            yield_delta_bps=yield_delta_bps,
            dxy_delta=dxy_delta,
        )

    return ChannelClassification(
        regime="MIXED_TUG_OF_WAR",
        gold_bias="Two-Way / Selective",
        summary="Cross-currents mixed; wait for yield, DXY, and session-close confirmation.",
        yield_delta_bps=yield_delta_bps,
        dxy_delta=dxy_delta,
    )


def attach_channel_context(payload: dict[str, Any], classification: ChannelClassification) -> dict[str, Any]:
    """Attach channel classification cleanly to an alert or digest payload."""
    enriched = dict(payload)
    guidance = dict(enriched.get("analyst_guidance") or {})
    guidance["macro_channel"] = {
        "regime": classification.regime,
        "gold_bias": classification.gold_bias,
        "yield_delta_bps": classification.yield_delta_bps,
        "dxy_delta": classification.dxy_delta,
        "summary": classification.summary,
    }
    enriched["analyst_guidance"] = guidance
    return enriched
