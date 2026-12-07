from __future__ import annotations

import argparse
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
from typing import Any

from src.config_loader import load_dotenv
from src.mark_notifications_read import load_notifications, mark_notifications_read


def create_handler(state_dir: Path) -> type[BaseHTTPRequestHandler]:
    class NotificationsHandler(BaseHTTPRequestHandler):
        def _send_json(self, status_code: int, payload: dict[str, Any]) -> None:
            body = json.dumps(payload, indent=2).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:
            self._send_json(200, {"ok": True})

        def do_GET(self) -> None:
            if self.path == "/api/notifications/unread":
                records = load_notifications(state_dir / "notifications.json")
                unread = sum(1 for r in records if not r.read)
                self._send_json(
                    200,
                    {
                        "unread_count": unread,
                        "badge_display": "99+" if unread > 99 else str(unread),
                        "notifications": [asdict(r) for r in records[:50]],
                    },
                )
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:
            if self.path != "/api/notifications/mark-read":
                self._send_json(404, {"error": "Not found"})
                return

            content_length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"
            try:
                data = json.loads(raw_body or "{}")
            except json.JSONDecodeError:
                self._send_json(400, {"error": "Invalid JSON body"})
                return

            if not isinstance(data, dict):
                self._send_json(400, {"error": "JSON body must be an object"})
                return

            notif_id = data.get("id")
            mark_all = bool(data.get("all", False))
            if notif_id is not None:
                notif_id = str(notif_id)

            if not mark_all and not notif_id:
                self._send_json(400, {"error": "Provide 'id' or 'all': true"})
                return

            result = mark_notifications_read(
                state_dir=state_dir,
                notif_id=notif_id,
                mark_all=mark_all,
            )
            self._send_json(200, result)

        def log_message(self, format: str, *args: Any) -> None:
            return

    return NotificationsHandler


def main() -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(description="HTTP/JSON endpoint for notification read state.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1).")
    parser.add_argument("--port", type=int, default=8085, help="Bind port (default: 8085).")
    args = parser.parse_args()

    state_dir = Path(os.getenv("STATE_DIR", "state"))
    server = ThreadingHTTPServer((args.host, args.port), create_handler(state_dir))
    print(f"Notifications API listening on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Notifications API.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
