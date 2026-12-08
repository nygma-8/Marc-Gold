from __future__ import annotations

import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

import logging
from src.config_loader import load_dotenv, load_thresholds_config
from src.market_feeds import (
    MarketFeedError,
    fetch_dxy_quote,
    fetch_public_dxy_quote,
    fetch_public_xau_usd_quote,
    fetch_xau_usd_quote,
)
from src.scheduled_runner import build_snapshot_from_feeds


class _FakeHttpResponse:
    """Minimal context manager mimicking urllib.request.urlopen responses."""

    def __init__(self, body: bytes, status: int = 200) -> None:
        self._stream = io.BytesIO(body)
        self._status = status

    def getcode(self) -> int:
        return self._status

    def read(self) -> bytes:
        return self._stream.read()

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self._stream.close()


class TestConfigLoader(unittest.TestCase):
    def test_load_dotenv_respects_existing_env_unless_override_true(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            env_file = Path(tmp_dir) / ".env"
            env_file.write_text(
                "# Comment line\n"
                "export TEST_ALERT_URL=https://from-dotenv.example/hook\n"
                'TEST_EXISTING_VAR="from-dotenv"\n',
                encoding="utf-8",
            )

            with patch.dict(os.environ, {"TEST_EXISTING_VAR": "from-os"}, clear=False):
                os.environ.pop("TEST_ALERT_URL", None)

                load_dotenv(env_file, override=False)
                self.assertEqual(os.environ.get("TEST_ALERT_URL"), "https://from-dotenv.example/hook")
                self.assertEqual(os.environ.get("TEST_EXISTING_VAR"), "from-os")

                load_dotenv(env_file, override=True)
                self.assertEqual(os.environ.get("TEST_EXISTING_VAR"), "from-dotenv")

    def test_load_thresholds_config_merges_alert_config_and_extras(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg_file = Path(tmp_dir) / "thresholds.json"
            cfg_file.write_text(
                json.dumps(
                    {
                        "dxy_upper_break": 105.5,
                        "real_yield_high_level_pct": 2.90,
                        "xau_default_support": 3610.0,
                        "default_cooldown_minutes": 45,
                    }
                ),
                encoding="utf-8",
            )

            alert_cfg, extra = load_thresholds_config(cfg_file)
            self.assertAlmostEqual(alert_cfg.dxy_upper_break, 105.5)
            self.assertAlmostEqual(alert_cfg.real_yield_high_level_pct, 2.90)
            self.assertAlmostEqual(extra["xau_default_support"], 3610.0)
            self.assertEqual(extra["default_cooldown_minutes"], 45)


class TestMarketFeeds(unittest.TestCase):
    @patch("src.market_feeds.urllib.request.urlopen")
    def test_fetch_dxy_parses_nested_json_quote(self, mock_urlopen) -> None:
        payload = json.dumps({"status": "ok", "data": {"dxy": 104.92}}).encode("utf-8")
        mock_urlopen.return_value = _FakeHttpResponse(payload)

        res = fetch_dxy_quote(
            fallback_dxy=104.0,
            feed_url="https://feed.example/dxy",
            api_key="secret-token",
        )

        self.assertFalse(res["is_fallback"])
        self.assertEqual(res["symbol"], "DXY")
        self.assertAlmostEqual(res["price"], 104.92)

    @patch("src.market_feeds.urllib.request.urlopen")
    def test_fetch_xau_usd_parses_plain_numeric_text(self, mock_urlopen) -> None:
        mock_urlopen.return_value = _FakeHttpResponse(b"3653.45\n")

        res = fetch_xau_usd_quote(
            fallback_xau=3600.0,
            feed_url="https://feed.example/xau",
        )

        self.assertFalse(res["is_fallback"])
        self.assertEqual(res["symbol"], "XAU/USD")
        self.assertAlmostEqual(res["price"], 3653.45)

    @patch("src.market_feeds.urllib.request.urlopen")
    def test_out_of_range_quote_falls_back_when_provided_or_raises(self, mock_urlopen) -> None:
        mock_urlopen.return_value = _FakeHttpResponse(b'{"price": 12.5}')

        fallback_res = fetch_dxy_quote(
            fallback_dxy=104.90,
            feed_url="https://feed.example/dxy",
        )
        self.assertTrue(fallback_res["is_fallback"])
        self.assertAlmostEqual(fallback_res["price"], 104.90)

        mock_urlopen.return_value = _FakeHttpResponse(b'{"price": 12.5}')
        with self.assertRaises(MarketFeedError):
            fetch_dxy_quote(
                fallback_dxy=None,
                feed_url="https://feed.example/dxy",
            )

    @patch("src.market_feeds.urllib.request.urlopen")
    def test_timeout_and_http_errors_fall_back_cleanly(self, mock_urlopen) -> None:
        mock_urlopen.side_effect = TimeoutError("feed timed out")

        res_xau = fetch_xau_usd_quote(
            fallback_xau=3653.40,
            feed_url="https://feed.example/xau",
            timeout_sec=5.0,
        )
        self.assertTrue(res_xau["is_fallback"])
        self.assertAlmostEqual(res_xau["price"], 3653.40)

        mock_urlopen.side_effect = urllib.error.HTTPError(
            url="https://feed.example/xau",
            code=503,
            msg="Service Unavailable",
            hdrs=None,
            fp=None,
        )
        with self.assertRaises(MarketFeedError):
            fetch_xau_usd_quote(
                fallback_xau=None,
                feed_url="https://feed.example/xau",
            )

    @patch("src.market_feeds.urllib.request.urlopen")
    def test_public_yahoo_dxy_and_xau_quotes_with_fallback_symbol(self, mock_urlopen) -> None:
        dxy_payload = json.dumps({
            "chart": {
                "result": [{
                    "meta": {"regularMarketPrice": 104.676, "regularMarketTime": 1796608800},
                    "indicators": {"quote": [{"close": [104.5, 104.676]}]},
                }]
            }
        }).encode("utf-8")
        mock_urlopen.return_value = _FakeHttpResponse(dxy_payload)
        dxy_res = fetch_public_dxy_quote(fallback_dxy=104.9)
        self.assertFalse(dxy_res["is_fallback"])
        self.assertAlmostEqual(dxy_res["price"], 104.676)
        self.assertEqual(dxy_res["adapter"], "Yahoo Finance DX-Y.NYB")

        xau_payload = json.dumps({
            "chart": {
                "result": [{
                    "meta": {"regularMarketPrice": 3784.25, "regularMarketTime": 1796608800},
                    "indicators": {"quote": [{"close": [3770.0, 3784.25]}]},
                }]
            }
        }).encode("utf-8")
        mock_urlopen.side_effect = [
            TimeoutError("GC=F timeout"),
            _FakeHttpResponse(xau_payload),
        ]
        xau_res = fetch_public_xau_usd_quote(fallback_xau=3653.4)
        self.assertFalse(xau_res["is_fallback"])
        self.assertAlmostEqual(xau_res["price"], 3784.25)
        self.assertEqual(xau_res["adapter"], "Yahoo Finance XAUUSD=X")

    @patch("src.scheduled_runner.fetch_public_xau_usd_quote")
    @patch("src.scheduled_runner.fetch_public_dxy_quote")
    @patch("src.scheduled_runner.fetch_latest_fred_dfii10")
    def test_build_snapshot_from_feeds_uses_public_adapters_by_default(
        self,
        mock_fred,
        mock_dxy,
        mock_xau,
    ) -> None:
        mock_fred.return_value = {"real_yield_10y_pct": 2.95, "is_fallback": False}
        mock_dxy.return_value = {"price": 104.68, "is_fallback": False}
        mock_xau.return_value = {"price": 3784.50, "is_fallback": False}

        with patch.dict(os.environ, {"DXY_FEED_URL": "", "XAU_USD_FEED_URL": ""}, clear=False):
            snap = build_snapshot_from_feeds(None, {"request_timeout_sec": 5.0}, logging.getLogger("test"))

        self.assertFalse(snap.data_stale_or_missing)
        self.assertAlmostEqual(snap.real_yield_10y_pct, 2.95)
        self.assertAlmostEqual(snap.dxy_level, 104.68)
        self.assertAlmostEqual(snap.xau_usd_price, 3784.50)


if __name__ == "__main__":
    unittest.main()
