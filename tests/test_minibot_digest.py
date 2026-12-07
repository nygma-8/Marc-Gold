from __future__ import annotations

import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from src.config_loader import load_dotenv
from src.minibot_digest import (
    LIVE_AND_SHORT_GOLD_VIDEOS,
    filter_videos_by_max_duration,
    render_digest,
)


class TestMinibotDigest(unittest.TestCase):
    def test_render_digest_for_10y_5y_and_2026(self) -> None:
        env_status = {
            "ALERT_WEBHOOK_URL": True,
            "ALERT_WEBHOOK_AUTH_TOKEN": False,
            "MONITOR_INTERVAL_SECONDS": True,
            "STATE_DIR": True,
            "LOG_DIR": True,
            "CONFIG_PATH": True,
            "FRED_API_KEY": False,
        }

        out_10y = render_digest("10y", env_status)
        self.assertIn("10-Year Window", out_10y)
        self.assertIn("8.5 / 10", out_10y)
        self.assertIn("ALERT_WEBHOOK_URL", out_10y)
        self.assertIn("Videos (<= 30m)", out_10y)
        self.assertNotIn("FRED_API_KEY", out_10y.splitlines()[-1])

        out_5y = render_digest("5y", env_status)
        self.assertIn("5-Year Window", out_5y)
        self.assertIn("7.5 / 10", out_5y)

        out_2026 = render_digest("2026", env_status)
        self.assertIn("Current Year (2026)", out_2026)
        self.assertIn("5.5 / 10", out_2026)

    def test_filter_videos_by_max_duration(self) -> None:
        all_30 = filter_videos_by_max_duration(LIVE_AND_SHORT_GOLD_VIDEOS, max_minutes=30.0, include_live=True)
        self.assertEqual(len(all_30), 7)

        short_only_no_live = filter_videos_by_max_duration(
            LIVE_AND_SHORT_GOLD_VIDEOS, max_minutes=5.0, include_live=False
        )
        self.assertEqual(len(short_only_no_live), 3)
        self.assertTrue(all((v.get("duration_minutes") or 0) <= 5.0 for v in short_only_no_live))

        with self.assertRaises(ValueError):
            filter_videos_by_max_duration(LIVE_AND_SHORT_GOLD_VIDEOS, max_minutes=-1.0)

    def test_render_digest_rejects_unknown_timeframe(self) -> None:
        with self.assertRaises(ValueError):
            render_digest("3y", {})

    def test_dotenv_integration_with_digest_status(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            env_path = Path(tmp_dir) / ".env"
            env_path.write_text(
                "ALERT_WEBHOOK_URL=https://hooks.example/gold\n"
                "FRED_API_KEY=demo_fred_key\n"
                "MONITOR_INTERVAL_SECONDS=300\n",
                encoding="utf-8",
            )

            tracked = [
                "ALERT_WEBHOOK_URL",
                "ALERT_WEBHOOK_AUTH_TOKEN",
                "MONITOR_INTERVAL_SECONDS",
                "STATE_DIR",
                "LOG_DIR",
                "CONFIG_PATH",
                "FRED_API_KEY",
            ]
            clean_env = {k: "" for k in tracked}

            with patch.dict("os.environ", clean_env, clear=False):
                load_dotenv(env_path, override=True)
                status = {k: bool(os.environ.get(k, "").strip()) for k in tracked}
                rendered = render_digest("2026", status)
                self.assertIn("ALERT_WEBHOOK_URL, MONITOR_INTERVAL_SECONDS, FRED_API_KEY", rendered)


if __name__ == "__main__":
    unittest.main()
