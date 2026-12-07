from __future__ import annotations

from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib import request

from src.discord_notifier import NotificationCenter
from src.mark_notifications_read import load_notifications, mark_notifications_read
from src.notifications_api import create_handler


class _FakeHttpResponse:
    def __init__(self, status: int = 204) -> None:
        self._status = status

    def getcode(self) -> int:
        return self._status

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None


class NotificationsTestCase(unittest.TestCase):
    def test_push_update_persists_and_formats_discord_embed(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            center = NotificationCenter(state_dir=tmpdir)
            self.assertEqual(center.unread_count, 0)

            dry_res = center.push_update(
                title="Dry-Run Macro Update",
                category="automated_monitor",
                details="DFII10 moved +7 bps",
                discord_webhook_url="",
            )
            self.assertEqual(dry_res["unread_count"], 1)
            self.assertFalse(dry_res["discord_pushed"])

            captured: dict[str, object] = {}

            def fake_urlopen(req, timeout=10.0):
                captured["url"] = req.full_url
                captured["payload"] = json.loads(req.data.decode("utf-8"))
                return _FakeHttpResponse(204)

            with patch("src.discord_notifier.request.urlopen", side_effect=fake_urlopen):
                live_res = center.push_update(
                    title="CPI Hot Print",
                    category="monthly_cycle",
                    details="Core CPI +0.4% m/m lifts real yields",
                    url="https://example.com/cpi",
                    discord_webhook_url="https://discord.com/api/webhooks/123/abc",
                )

            self.assertTrue(live_res["discord_pushed"])
            self.assertEqual(live_res["unread_count"], 2)
            payload = captured["payload"]
            assert isinstance(payload, dict)
            embed = payload["embeds"][0]
            self.assertEqual(embed["color"], 0xEF4444)
            self.assertEqual(embed["title"], "CPI Hot Print")
            self.assertEqual(embed["url"], "https://example.com/cpi")
            self.assertEqual(embed["fields"][1]["value"], "**2**")

    def test_mark_notifications_read_single_and_all(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            center = NotificationCenter(state_dir=tmpdir)
            for idx in range(3):
                center.push_update(title=f"Event {idx}", category="monthly_cycle", discord_webhook_url="")

            loaded = load_notifications(Path(tmpdir) / "notifications.json")
            self.assertEqual(len(loaded), 3)
            target_id = loaded[0].id

            res_single = mark_notifications_read(tmpdir, notif_id=target_id)
            self.assertEqual(res_single["marked_ids"], [target_id])
            self.assertEqual(res_single["unread_count"], 2)

            res_all = mark_notifications_read(tmpdir, mark_all=True)
            self.assertEqual(len(res_all["marked_ids"]), 3)
            self.assertEqual(res_all["unread_count"], 0)
            self.assertEqual(res_all["badge_display"], "0")

    def test_notifications_http_endpoints(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            center = NotificationCenter(state_dir=tmpdir)
            for idx in range(105):
                center.push_update(title=f"Item {idx}", category="macro_update", discord_webhook_url="")

            server = ThreadingHTTPServer(("127.0.0.1", 0), create_handler(Path(tmpdir)))
            port = server.server_address[1]
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with request.urlopen(f"http://127.0.0.1:{port}/api/notifications/unread", timeout=5) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(data["unread_count"], 100)
                self.assertEqual(data["badge_display"], "99+")

                post_req = request.Request(
                    f"http://127.0.0.1:{port}/api/notifications/mark-read",
                    data=json.dumps({"all": True}).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with request.urlopen(post_req, timeout=5) as resp:
                    mark_res = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(mark_res["unread_count"], 0)
                self.assertEqual(mark_res["badge_display"], "0")
            finally:
                server.shutdown()
                server.server_close()


if __name__ == "__main__":
    unittest.main()
