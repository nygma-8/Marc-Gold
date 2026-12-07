from __future__ import annotations

import subprocess
import sys
import unittest

from src.navigator_panel import (
    INDICATOR_GUIDES,
    START_HERE_STEPS,
    get_navigator_data,
    render_navigator_panel,
)


class TestNavigatorPanel(unittest.TestCase):
    def test_render_navigator_panel_sections(self) -> None:
        full = render_navigator_panel("all")
        self.assertIn("=== GOLD MACRO MONITOR | NAVIGATOR PANEL ===", full)
        self.assertIn("[1. WHERE TO START]", full)
        self.assertIn("[2. HOW TO READ THE INDICATORS]", full)
        self.assertIn("[3. HOW TO READ THE ANALYSIS]", full)

        start_only = render_navigator_panel("start")
        self.assertIn("[1. WHERE TO START]", start_only)
        self.assertNotIn("[2. HOW TO READ THE INDICATORS]", start_only)

        ind_only = render_navigator_panel("indicators")
        self.assertIn("10-Year TIPS Real Yield (DFII10)", ind_only)
        self.assertNotIn("[1. WHERE TO START]", ind_only)

        analysis_only = render_navigator_panel("analysis")
        self.assertIn("[3. HOW TO READ THE ANALYSIS]", analysis_only)
        self.assertNotIn("[1. WHERE TO START]", analysis_only)

    def test_get_navigator_data_structure(self) -> None:
        data = get_navigator_data()
        self.assertEqual(len(data["start_steps"]), len(START_HERE_STEPS))
        self.assertEqual(len(data["indicators"]), len(INDICATOR_GUIDES))
        self.assertEqual(data["start_steps"][0]["step_number"], 1)

    def test_cli_navigator_and_with_navigator_flags(self) -> None:
        nav_proc = subprocess.run(
            [sys.executable, "-m", "src.minibot_digest", "--navigator", "all"],
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn("=== GOLD MACRO MONITOR | NAVIGATOR PANEL ===", nav_proc.stdout)
        self.assertIn("[3. HOW TO READ THE ANALYSIS]", nav_proc.stdout)

        combined_proc = subprocess.run(
            [sys.executable, "-m", "src.minibot_digest", "--timeframe", "current", "--with-navigator"],
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn("=== GOLD & FED MINIBOT DIGEST |", combined_proc.stdout)
        self.assertIn("[1. WHERE TO START]", combined_proc.stdout)
        self.assertNotIn("[2. HOW TO READ THE INDICATORS]", combined_proc.stdout)


if __name__ == "__main__":
    unittest.main()
