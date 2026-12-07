from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import threading
import unittest

from src.macro_monitor import AlertConfig, MacroSnapshot, evaluate_snapshot
from src.webhook_dispatcher import post_webhook_with_retry


class TestWebhookDispatcher(unittest.TestCase):
    def test_503_and_429_retries_then_succeeds(self) -> None:
        state = {"count": 0, "bodies": []}

        class _Handler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(length).decode("utf-8")
                state["bodies"].append(json.loads(body))
                state["count"] += 1
                if state["count"] == 1:
                    self.send_response(503)
                    self.end_headers()
                    return
                if state["count"] == 2:
                    self.send_response(429)
                    self.send_header("Retry-After", "0.25")
                    self.end_headers()
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"ok":true}')

            def log_message(self, format: str, *args) -> None:
                return

        server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_address[1]}/hook"
            res = post_webhook_with_retry(
                url,
                {"tier": 1, "code": "REAL_YIELD_MOVE", "title": "Test", "message": "Msg"},
                timeout_sec=3.0,
                max_attempts=3,
            )
            self.assertEqual(res["status"], "delivered")
            self.assertEqual(res["attempts"], 3)
            self.assertEqual(state["count"], 3)
        finally:
            server.shutdown()
            server.server_close()

    def test_direction_scoped_cooldown_keys(self) -> None:
        cfg = AlertConfig()
        prev = MacroSnapshot(
            timestamp_utc="2026-12-05T00:00:00+00:00",
            real_yield_10y_pct=2.80,
            dxy_level=104.2,
            fed_hike_25bps_prob_pct=85.0,
            fed_hike_50bps_prob_pct=4.0,
            xau_usd_price=3670.0,
        )
        up = MacroSnapshot(
            timestamp_utc="2026-12-06T00:00:00+00:00",
            real_yield_10y_pct=2.95,
            dxy_level=104.2,
            fed_hike_25bps_prob_pct=85.0,
            fed_hike_50bps_prob_pct=4.0,
            xau_usd_price=3670.0,
        )
        alerts = evaluate_snapshot(up, prev, cfg)
        keys = [a["cooldown_key"] for a in alerts]
        self.assertIn("REAL_YIELD_MOVE:BEARISH_GOLD", keys)
        self.assertIn("REAL_YIELD_HIGH_LEVEL:BEARISH_GOLD", keys)


if __name__ == "__main__":
    unittest.main()
