from __future__ import annotations

import io
import unittest
from unittest.mock import patch
import urllib.error

from src.fred_dfii10 import FredFetchError, fetch_latest_fred_dfii10, parse_fred_dfii10_csv


class _FakeCsvResponse:
    def __init__(self, text: str, status: int = 200) -> None:
        self._stream = io.BytesIO(text.encode("utf-8"))
        self._status = status

    def getcode(self) -> int:
        return self._status

    def read(self) -> bytes:
        return self._stream.read()

    def __enter__(self) -> _FakeCsvResponse:
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self._stream.close()


class TestFredDfii10(unittest.TestCase):
    def test_parse_walks_past_dot_rows_and_malformed_lines(self) -> None:
        csv_data = (
            "DATE,DFII10\n"
            "2026-12-01,2.90\n"
            "bad-line-without-comma\n"
            "2026-12-02,not_a_float\n"
            "2026-12-03,2.95\n"
            "2026-12-04,2.89\n"
            "2026-12-05,.\n"
        )
        rows = parse_fred_dfii10_csv(csv_data)
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[-1], ("2026-12-04", 2.89))

    @patch("src.fred_dfii10.urllib.request.urlopen")
    def test_fetch_latest_fred_dfii10_computes_bps_move(self, mock_urlopen) -> None:
        csv_data = "DATE,DFII10\n2026-12-03,2.95\n2026-12-04,2.89\n2026-12-05,.\n"
        mock_urlopen.return_value = _FakeCsvResponse(csv_data)

        res = fetch_latest_fred_dfii10(fallback_yield_pct=2.50)
        self.assertFalse(res["is_fallback"])
        self.assertAlmostEqual(res["real_yield_10y_pct"], 2.89)
        self.assertAlmostEqual(res["move_bps"], -6.0)

    @patch("src.fred_dfii10.urllib.request.urlopen")
    def test_timeout_triggers_fallback_or_raises(self, mock_urlopen) -> None:
        mock_urlopen.side_effect = TimeoutError("FRED timed out")

        res = fetch_latest_fred_dfii10(fallback_yield_pct=2.89, timeout_sec=2.0)
        self.assertTrue(res["is_fallback"])
        self.assertAlmostEqual(res["real_yield_10y_pct"], 2.89)

        mock_urlopen.side_effect = urllib.error.URLError("offline")
        with self.assertRaises(FredFetchError):
            fetch_latest_fred_dfii10(fallback_yield_pct=None)


if __name__ == "__main__":
    unittest.main()
