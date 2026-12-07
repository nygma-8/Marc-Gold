from __future__ import annotations

import unittest

from src.channel_classifier import (
    ChannelClassification,
    attach_channel_context,
    classify_macro_channel,
)
from src.cot_positioning import (
    CotAssessment,
    attach_cot_context,
    evaluate_cot_positioning,
)


class TestChannelClassifier(unittest.TestCase):
    def test_rates_headwind_with_brent_spike(self) -> None:
        res = classify_macro_channel(
            prev_real_yield_pct=2.85,
            curr_real_yield_pct=2.95,
            prev_dxy=104.5,
            curr_dxy=104.6,
            prev_brent=72.0,
            curr_brent=74.0,
        )
        self.assertEqual(res.regime, "RATES_HEADWIND")
        self.assertEqual(res.gold_bias, "Bearish Pressure")
        self.assertEqual(res.yield_delta_bps, 10.0)
        self.assertIn("rates channel overriding safe-haven bid", res.summary)

    def test_rates_headwind_on_dxy_strength_alone(self) -> None:
        res = classify_macro_channel(
            prev_real_yield_pct=2.89,
            curr_real_yield_pct=2.90,
            prev_dxy=104.4,
            curr_dxy=104.95,
        )
        self.assertEqual(res.regime, "RATES_HEADWIND")
        self.assertEqual(res.gold_bias, "Bearish Pressure")
        self.assertEqual(res.dxy_delta, 0.55)

    def test_safe_haven_tailwind_when_yields_and_dxy_ease(self) -> None:
        res = classify_macro_channel(
            prev_real_yield_pct=2.95,
            curr_real_yield_pct=2.88,
            prev_dxy=105.2,
            curr_dxy=104.8,
        )
        self.assertEqual(res.regime, "SAFE_HAVEN_TAILWIND")
        self.assertEqual(res.gold_bias, "Bullish Support")
        self.assertEqual(res.yield_delta_bps, -7.0)
        self.assertEqual(res.dxy_delta, -0.4)

    def test_mixed_tug_of_war_when_divergent(self) -> None:
        res = classify_macro_channel(
            prev_real_yield_pct=2.95,
            curr_real_yield_pct=2.89,
            prev_dxy=104.8,
            curr_dxy=104.9,
        )
        self.assertEqual(res.regime, "MIXED_TUG_OF_WAR")
        self.assertEqual(res.gold_bias, "Two-Way / Selective")

    def test_attach_channel_context_preserves_existing_guidance(self) -> None:
        cls = ChannelClassification(
            regime="RATES_HEADWIND",
            gold_bias="Bearish Pressure",
            summary="Test summary",
            yield_delta_bps=6.0,
            dxy_delta=0.3,
        )
        enriched = attach_channel_context({"rule_id": "X", "analyst_guidance": {"note": "keep"}}, cls)
        self.assertEqual(enriched["analyst_guidance"]["note"], "keep")
        self.assertEqual(enriched["analyst_guidance"]["macro_channel"]["regime"], "RATES_HEADWIND")


class TestCotPositioning(unittest.TestCase):
    def test_crowded_long(self) -> None:
        res = evaluate_cot_positioning(
            managed_money_longs=210000,
            managed_money_shorts=45000,
            open_interest=500000,
        )
        self.assertEqual(res.regime, "CROWDED_LONG")
        self.assertEqual(res.risk_profile, "Liquidation Risk")
        self.assertEqual(res.net_managed_money, 165000)
        self.assertEqual(res.net_pct_oi, 33.0)

    def test_light_or_short(self) -> None:
        res = evaluate_cot_positioning(
            managed_money_longs=142000,
            managed_money_shorts=104000,
            open_interest=510000,
        )
        self.assertEqual(res.regime, "LIGHT_OR_SHORT")
        self.assertEqual(res.risk_profile, "Upside Squeeze Room")
        self.assertEqual(res.net_managed_money, 38000)
        self.assertEqual(res.net_pct_oi, 7.45)

    def test_balanced_positioning(self) -> None:
        res = evaluate_cot_positioning(
            managed_money_longs=165000,
            managed_money_shorts=75000,
            open_interest=500000,
        )
        self.assertEqual(res.regime, "BALANCED")
        self.assertEqual(res.net_pct_oi, 18.0)

    def test_invalid_inputs_raise_value_error(self) -> None:
        with self.assertRaises(ValueError):
            evaluate_cot_positioning(-1, 1000, 50000)
        with self.assertRaises(ValueError):
            evaluate_cot_positioning(1000, 1000, 0)

    def test_attach_cot_context(self) -> None:
        cot = CotAssessment(
            regime="BALANCED",
            risk_profile="Moderate / Two-Way",
            summary="Balanced futures positioning.",
            managed_money_longs=165000,
            managed_money_shorts=75000,
            open_interest=500000,
            net_managed_money=90000,
            net_pct_oi=18.0,
            long_short_ratio=2.2,
        )
        payload = attach_cot_context({"rule_id": "MINIBOT_DIGEST_2026"}, cot)
        self.assertEqual(payload["analyst_guidance"]["cot_positioning"]["net_pct_oi"], 18.0)


if __name__ == "__main__":
    unittest.main()
