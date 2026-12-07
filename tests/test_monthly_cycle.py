from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import tempfile
import unittest

from src.minibot_digest import render_digest
from src.monthly_cycle import (
    RECURRING_MONTHLY_CATALYSTS,
    append_monthly_event,
    evaluate_monthly_news,
    get_active_month_checklist,
)


class TestMonthlyCycle(unittest.TestCase):
    def test_evaluate_monthly_news_tilts(self) -> None:
        dt = datetime(2026, 12, 6, 12, 0, tzinfo=timezone.utc)

        dovish = evaluate_monthly_news(
            event_category="NFP",
            headline="Monthly payrolls missed consensus while wage growth cooled",
            actual_vs_consensus="weak miss",
            real_yield_reaction_bps=-6.0,
            dxy_reaction=-0.30,
            source_url="https://www.bls.gov/",
            as_of_utc=dt,
        )
        self.assertEqual(dovish.month_label, "December 2026")
        self.assertEqual(dovish.policy_tilt, "DOVISH_SUPPORT")
        self.assertIn("December 2026", dovish.gold_implication)

        hawkish = evaluate_monthly_news(
            event_category="CPI",
            headline="Core CPI beat expectations",
            actual_vs_consensus="hot beat",
            real_yield_reaction_bps=5.5,
            dxy_reaction=0.25,
            as_of_utc=dt,
        )
        self.assertEqual(hawkish.policy_tilt, "HAWKISH_PRESSURE")

        stagflation = evaluate_monthly_news(
            event_category="Oil Shock",
            headline="Energy supply disruption lifted crude while yields stayed flat",
            actual_vs_consensus="supply shock",
            real_yield_reaction_bps=1.0,
            dxy_reaction=0.05,
            as_of_utc=dt,
        )
        self.assertEqual(stagflation.policy_tilt, "STAGFLATION_MIXED")

    def test_append_monthly_event_and_digest_integration(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            dt = datetime(2026, 12, 6, 12, 0, tzinfo=timezone.utc)
            ev = evaluate_monthly_news(
                event_category="NFP",
                headline="Payrolls missed consensus as wage inflation eased",
                actual_vs_consensus="weak miss",
                real_yield_reaction_bps=-6.0,
                dxy_reaction=-0.30,
                source_url="https://www.bls.gov/",
                as_of_utc=dt,
            )
            out_path = append_monthly_event(tmp_dir, ev)
            self.assertTrue(out_path.exists())
            stored = json.loads(Path(out_path).read_text(encoding="utf-8"))
            self.assertEqual(len(stored), 1)
            self.assertEqual(stored[0]["policy_tilt"], "DOVISH_SUPPORT")

            digest = render_digest(
                "current",
                {"ALERT_WEBHOOK_URL": False},
                state_dir=tmp_dir,
                as_of_utc=dt,
            )
            self.assertIn("Monthly Cycle  : December 2026 (6 recurring catalyst tracks active)", digest)
            self.assertIn("Logged Monthly Triggers:", digest)
            self.assertIn("[DOVISH_SUPPORT] Payrolls missed consensus as wage inflation eased", digest)

    def test_get_active_month_checklist(self) -> None:
        dt = datetime(2027, 1, 15, 0, 0, tzinfo=timezone.utc)
        checklist = get_active_month_checklist(dt)
        self.assertEqual(checklist["active_month"], "January 2027")
        self.assertEqual(len(checklist["recurring_catalysts"]), len(RECURRING_MONTHLY_CATALYSTS))
        self.assertEqual(len(RECURRING_MONTHLY_CATALYSTS), 6)


if __name__ == "__main__":
    unittest.main()
