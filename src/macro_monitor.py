from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any


class ConfigError(ValueError):
    """Raised when AlertConfig receives invalid thresholds."""


@dataclass
class AlertConfig:
    real_yield_move_bps_trigger: float = 10.0
    real_yield_high_level_pct: float = 2.95
    dxy_upper_break: float = 105.0
    dxy_lower_break: float = 103.5
    fed_prob_shift_pct_trigger: float = 10.0
    fed_50bps_tail_trigger_pct: float = 10.0
    event_surprise_trigger: float = 0.20

    def __post_init__(self) -> None:
        numeric_fields = (
            "real_yield_move_bps_trigger",
            "real_yield_high_level_pct",
            "dxy_upper_break",
            "dxy_lower_break",
            "fed_prob_shift_pct_trigger",
            "fed_50bps_tail_trigger_pct",
            "event_surprise_trigger",
        )
        for name in numeric_fields:
            val = getattr(self, name)
            if isinstance(val, bool) or not isinstance(val, (int, float)):
                raise ConfigError(f"{name} must be a number.")
            fval = float(val)
            if math.isnan(fval) or math.isinf(fval):
                raise ConfigError(f"{name} must be finite.")
            if fval < 0.0:
                raise ConfigError(f"{name} must be non-negative.")
            setattr(self, name, fval)

        if self.fed_prob_shift_pct_trigger > 100.0:
            raise ConfigError("fed_prob_shift_pct_trigger cannot exceed 100.")
        if self.fed_50bps_tail_trigger_pct > 100.0:
            raise ConfigError("fed_50bps_tail_trigger_pct cannot exceed 100.")
        if self.dxy_lower_break >= self.dxy_upper_break:
            raise ConfigError("dxy_lower_break must be strictly less than dxy_upper_break.")


@dataclass
class MacroSnapshot:
    timestamp_utc: str
    real_yield_10y_pct: float
    dxy_level: float
    fed_hike_25bps_prob_pct: float
    fed_hike_50bps_prob_pct: float
    xau_usd_price: float
    xau_support: float = 3630.0
    xau_resistance: float = 3712.0
    event_name: str | None = None
    event_surprise_bps_or_pct: float | None = None
    data_stale_or_missing: bool = False


def evaluate_snapshot(
    current: MacroSnapshot,
    previous: MacroSnapshot | None,
    config: AlertConfig,
) -> list[dict[str, Any]]:
    """Evaluate Tier 1-4 gold macro rules with direction-scoped cooldown keys."""
    alerts: list[dict[str, Any]] = []

    def add_alert(
        tier: int,
        code: str,
        bias_direction: str,
        title: str,
        message: str,
        metric: str,
        threshold: str,
    ) -> None:
        cooldown_key = f"{code}:{bias_direction}"
        alerts.append(
            {
                "schema": "marc-gold.alert.v1",
                "tier": tier,
                "code": code,
                "bias_direction": bias_direction,
                "cooldown_key": cooldown_key,
                "title": title,
                "message": message,
                "metric": metric,
                "threshold": threshold,
                "is_fallback": current.data_stale_or_missing,
                "observed_at": current.timestamp_utc,
            }
        )

    if previous is not None:
        move_bps = (current.real_yield_10y_pct - previous.real_yield_10y_pct) * 100.0
        if abs(move_bps) >= config.real_yield_move_bps_trigger:
            bias = "BEARISH_GOLD" if move_bps >= 0 else "BULLISH_GOLD"
            add_alert(
                1,
                "REAL_YIELD_MOVE",
                bias,
                f"10Y Real Yield move ({move_bps:+.1f} bps)",
                f"DFII10 shifted from {previous.real_yield_10y_pct:.2f}% to {current.real_yield_10y_pct:.2f}%.",
                f"{move_bps:+.1f} bps",
                f"±{config.real_yield_move_bps_trigger:.1f} bps",
            )

        fed_shift = current.fed_hike_25bps_prob_pct - previous.fed_hike_25bps_prob_pct
        if abs(fed_shift) >= config.fed_prob_shift_pct_trigger:
            bias = "HAWKISH" if fed_shift >= 0 else "DOVISH"
            add_alert(
                2,
                "FED_PROB_SHIFT",
                bias,
                f"Fed 25 bps probability shift ({fed_shift:+.1f} pp)",
                f"25 bps probability moved from {previous.fed_hike_25bps_prob_pct:.1f}% to {current.fed_hike_25bps_prob_pct:.1f}%.",
                f"{fed_shift:+.1f} pp",
                f"±{config.fed_prob_shift_pct_trigger:.1f} pp",
            )

    if current.real_yield_10y_pct >= config.real_yield_high_level_pct:
        add_alert(
            1,
            "REAL_YIELD_HIGH_LEVEL",
            "BEARISH_GOLD",
            f"10Y Real Yield high regime ({current.real_yield_10y_pct:.2f}%)",
            f"DFII10 reached {current.real_yield_10y_pct:.2f}% (>= {config.real_yield_high_level_pct:.2f}%).",
            f"{current.real_yield_10y_pct:.2f}%",
            f">= {config.real_yield_high_level_pct:.2f}%",
        )

    if current.dxy_level >= config.dxy_upper_break:
        add_alert(
            1,
            "DXY_UPPER_BREAK",
            "BEARISH_GOLD",
            f"DXY broke upper boundary ({current.dxy_level:.2f})",
            f"DXY crossed above {config.dxy_upper_break:.2f}.",
            f"{current.dxy_level:.2f}",
            f">= {config.dxy_upper_break:.2f}",
        )
    elif current.dxy_level <= config.dxy_lower_break:
        add_alert(
            1,
            "DXY_LOWER_BREAK",
            "BULLISH_GOLD",
            f"DXY broke lower boundary ({current.dxy_level:.2f})",
            f"DXY fell below {config.dxy_lower_break:.2f}.",
            f"{current.dxy_level:.2f}",
            f"<= {config.dxy_lower_break:.2f}",
        )

    if current.xau_usd_price <= current.xau_support:
        add_alert(
            1,
            "XAU_SUPPORT_TEST",
            "BEARISH_GOLD",
            f"XAU/USD testing support (${current.xau_usd_price:.2f})",
            f"Gold spot (${current.xau_usd_price:.2f}) reached support (${current.xau_support:.2f}).",
            f"${current.xau_usd_price:.2f}",
            f"<= ${current.xau_support:.2f}",
        )
    elif current.xau_usd_price >= current.xau_resistance:
        add_alert(
            1,
            "XAU_RESISTANCE_BREAK",
            "BULLISH_GOLD",
            f"XAU/USD broke resistance (${current.xau_usd_price:.2f})",
            f"Gold spot (${current.xau_usd_price:.2f}) broke resistance (${current.xau_resistance:.2f}).",
            f"${current.xau_usd_price:.2f}",
            f">= ${current.xau_resistance:.2f}",
        )

    if current.fed_hike_50bps_prob_pct >= config.fed_50bps_tail_trigger_pct:
        add_alert(
            2,
            "FED_50BPS_TAIL",
            "HAWKISH",
            f"Fed 50 bps tail elevated ({current.fed_hike_50bps_prob_pct:.1f}%)",
            f"50 bps tail probability reached {current.fed_hike_50bps_prob_pct:.1f}%.",
            f"{current.fed_hike_50bps_prob_pct:.1f}%",
            f">= {config.fed_50bps_tail_trigger_pct:.1f}%",
        )

    if (
        current.event_surprise_bps_or_pct is not None
        and abs(current.event_surprise_bps_or_pct) >= config.event_surprise_trigger
    ):
        bias = "HAWKISH" if current.event_surprise_bps_or_pct >= 0 else "DOVISH"
        add_alert(
            3,
            "MACRO_EVENT_SURPRISE",
            bias,
            f"Event shock: {current.event_name or 'Scheduled Print'}",
            f"Surprise ({current.event_surprise_bps_or_pct:+.2f}) exceeded ±{config.event_surprise_trigger:.2f}.",
            f"{current.event_surprise_bps_or_pct:+.2f}",
            f"±{config.event_surprise_trigger:.2f}",
        )

    if current.data_stale_or_missing:
        add_alert(
            4,
            "DATA_FEED_STALE",
            "NEUTRAL",
            "Unverified / Stale Data Feed (DATA_FEED_STALE)",
            "Fallback prior values active. Treat as unverified context and do not act on stale alerts.",
            "fallback",
            "0 fallback feeds",
        )

    return alerts
