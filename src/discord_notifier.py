from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from typing import Any
from urllib import error, request


@dataclass
class NotificationRecord:
    id: str
    title: str
    category: str
    created_at_utc: str
    read: bool = False
    url: str = ""
    details: str = ""


class NotificationCenter:
    def __init__(self, state_dir: str | Path = "state") -> None:
        self.path = Path(state_dir) / "notifications.json"
        self.records: list[NotificationRecord] = []
        self._load()

    def _load(self) -> None:
        if not self.path.exists():
            self.records = []
            return
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(raw, list):
                loaded: list[NotificationRecord] = []
                for row in raw:
                    if isinstance(row, dict) and {"id", "title", "category", "created_at_utc"} <= set(row.keys()):
                        loaded.append(
                            NotificationRecord(
                                id=str(row["id"]),
                                title=str(row["title"]),
                                category=str(row["category"]),
                                created_at_utc=str(row["created_at_utc"]),
                                read=bool(row.get("read", False)),
                                url=str(row.get("url", "")),
                                details=str(row.get("details", "")),
                            )
                        )
                self.records = loaded
        except (OSError, json.JSONDecodeError, TypeError):
            self.records = []

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps([asdict(r) for r in self.records], indent=2), encoding="utf-8")
        tmp.replace(self.path)

    @property
    def unread_count(self) -> int:
        return sum(1 for r in self.records if not r.read)

    def push_update(
        self,
        title: str,
        category: str = "macro_update",
        details: str = "",
        url: str = "",
        discord_webhook_url: str | None = None,
        timeout_seconds: float = 10.0,
    ) -> dict[str, Any]:
        """Record a new notification (raising the red bell badge) and push to Discord if configured."""
        now_iso = datetime.now(timezone.utc).isoformat()
        rec = NotificationRecord(
            id=f"notif-{len(self.records) + 1}-{int(datetime.now(timezone.utc).timestamp() * 1000)}",
            title=title.strip(),
            category=category.strip(),
            created_at_utc=now_iso,
            read=False,
            url=url.strip(),
            details=details.strip(),
        )
        self.records.insert(0, rec)
        self.records = self.records[:100]
        self._save()

        webhook_url = (
            discord_webhook_url
            or os.getenv("DISCORD_WEBHOOK_URL")
            or os.getenv("ALERT_WEBHOOK_URL")
            or ""
        ).strip()

        if not webhook_url:
            return {
                "notification": asdict(rec),
                "unread_count": self.unread_count,
                "discord_pushed": False,
                "reason": "No DISCORD_WEBHOOK_URL or ALERT_WEBHOOK_URL set",
            }

        badge_num = "99+" if self.unread_count > 99 else str(self.unread_count)
        embed: dict[str, Any] = {
            "title": rec.title,
            "description": rec.details or f"Category: `{rec.category}`",
            "color": 0xEF4444,
            "timestamp": rec.created_at_utc,
            "fields": [
                {"name": "Category", "value": f"`{rec.category}`", "inline": True},
                {"name": "Unread Badge", "value": f"**{badge_num}**", "inline": True},
            ],
        }
        if rec.url:
            embed["url"] = rec.url

        payload = {
            "content": f"**New Update ({badge_num} unread)**",
            "embeds": [embed],
        }

        body = json.dumps(payload).encode("utf-8")
        req = request.Request(
            webhook_url,
            data=body,
            headers={
                "Content-Type": "application/json",
                "User-Agent": "GoldMacroMonitor/1.0",
            },
            method="POST",
        )

        try:
            with request.urlopen(req, timeout=timeout_seconds) as resp:
                status = resp.getcode()
                return {
                    "notification": asdict(rec),
                    "unread_count": self.unread_count,
                    "discord_pushed": 200 <= status < 300,
                    "http_status": status,
                }
        except error.HTTPError as exc:
            return {
                "notification": asdict(rec),
                "unread_count": self.unread_count,
                "discord_pushed": False,
                "http_status": exc.code,
                "error": exc.reason,
            }
        except error.URLError as exc:
            return {
                "notification": asdict(rec),
                "unread_count": self.unread_count,
                "discord_pushed": False,
                "error": str(exc.reason),
            }
