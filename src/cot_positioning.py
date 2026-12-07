from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class CotAssessment:
    regime: str  # "CROWDED_LONG" | "LIGHT_OR_SHORT" | "BALANCED"
    risk_profile: str
    summary: str
    managed_money_longs: int
    managed_money_shorts: int
    open_interest: int
    net_managed_money: int
    net_pct_oi: float
    long_short_ratio: float

    @property
    def crowding_flag(self) -> str:
        return self.regime

    @property
    def net_pct_of_oi(self) -> float:
        return self.net_pct_oi


def evaluate_cot_positioning(
    managed_money_longs: int,
    managed_money_shorts: int,
    open_interest: int,
    crowded_pct_oi: float = 25.0,
    light_pct_oi: float = 10.0,
) -> CotAssessment:
    """Evaluate CFTC Disaggregated Managed Money positioning for squeeze vs. liquidation risk."""
    if managed_money_longs < 0 or managed_money_shorts < 0:
        raise ValueError("Managed Money longs and shorts must be non-negative.")
    if open_interest <= 0:
        raise ValueError("Open interest must be strictly positive.")

    net_mm = int(managed_money_longs) - int(managed_money_shorts)
    net_pct_oi = round((net_mm / float(open_interest)) * 100.0, 2)
    ls_ratio = round(
        float(managed_money_longs) / float(managed_money_shorts)
        if managed_money_shorts > 0
        else float(managed_money_longs),
        2,
    )

    if net_pct_oi >= crowded_pct_oi:
        return CotAssessment(
            regime="CROWDED_LONG",
            risk_profile="Liquidation Risk",
            summary=(
                f"Managed Money net longs at +{net_mm:,} ({net_pct_oi:.2f}% of OI); "
                "extreme net longs raise liquidation risk on hawkish shocks."
            ),
            managed_money_longs=int(managed_money_longs),
            managed_money_shorts=int(managed_money_shorts),
            open_interest=int(open_interest),
            net_managed_money=net_mm,
            net_pct_oi=net_pct_oi,
            long_short_ratio=ls_ratio,
        )

    if net_pct_oi <= light_pct_oi:
        return CotAssessment(
            regime="LIGHT_OR_SHORT",
            risk_profile="Upside Squeeze Room",
            summary=(
                f"Managed Money net positioning at {net_mm:+,} ({net_pct_oi:.2f}% of OI); "
                "light positioning leaves room for upside squeezes if macro shifts."
            ),
            managed_money_longs=int(managed_money_longs),
            managed_money_shorts=int(managed_money_shorts),
            open_interest=int(open_interest),
            net_managed_money=net_mm,
            net_pct_oi=net_pct_oi,
            long_short_ratio=ls_ratio,
        )

    return CotAssessment(
        regime="BALANCED",
        risk_profile="Moderate / Two-Way",
        summary=(
            f"Managed Money net longs at +{net_mm:,} ({net_pct_oi:.2f}% of OI); "
            "balanced futures positioning without extreme crowding."
        ),
        managed_money_longs=int(managed_money_longs),
        managed_money_shorts=int(managed_money_shorts),
        open_interest=int(open_interest),
        net_managed_money=net_mm,
        net_pct_oi=net_pct_oi,
        long_short_ratio=ls_ratio,
    )


def attach_cot_context(payload: dict[str, Any], assessment: CotAssessment) -> dict[str, Any]:
    """Attach CFTC COT positioning assessment cleanly to an alert or digest payload."""
    enriched = dict(payload)
    guidance = dict(enriched.get("analyst_guidance") or {})
    guidance["cot_positioning"] = {
        "regime": assessment.regime,
        "risk_profile": assessment.risk_profile,
        "net_managed_money": assessment.net_managed_money,
        "net_pct_oi": assessment.net_pct_oi,
        "long_short_ratio": assessment.long_short_ratio,
        "open_interest": assessment.open_interest,
        "summary": assessment.summary,
    }
    enriched["analyst_guidance"] = guidance
    return enriched
