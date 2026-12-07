from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import json
import os
from pathlib import Path
import sys
from typing import Any

from src.config_loader import load_dotenv


@dataclass
class NotificationRecord:
    id: str
    title: str
    category: str
    created_at_utc: str
    read: bool = False
    url: str = ""
    details: str = ""


def load_notifications(path: Path) -> list[NotificationRecord]:
    if not path.exists():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    if not isinstance(raw, list):
        return []
    records: list[NotificationRecord] = []
    for row in raw:
        if isinstance(row, dict) and {"id", "title", "category", "created_at_utc"} <= set(row.keys()):
            records.append(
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
    return records


def save_notifications(path: Path, records: list[NotificationRecord]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps([asdict(r) for r in records], indent=2), encoding="utf-8")
    tmp_path.replace(path)


def mark_notifications_read(
    state_dir: str | Path = "state",
    notif_id: str | None = None,
    mark_all: bool = False,
) -> dict[str, Any]:
    path = Path(state_dir) / "notifications.json"
    records = load_notifications(path)

    matched_ids: list[str] = []
    for rec in records:
        if mark_all or (notif_id is not None and rec.id == notif_id):
            rec.read = True
            matched_ids.append(rec.id)

    save_notifications(path, records)
    unread_count = sum(1 for r in records if not r.read)
    return {
        "file": str(path),
        "marked_ids": matched_ids,
        "unread_count": unread_count,
        "badge_display": "99+" if unread_count > 99 else str(unread_count),
    }


def main() -> int:
    load_dotenv()

    parser = argparse.ArgumentParser(description="Mark notifications as read in state/notifications.json.")
    parser.add_argument("--id", dest="notif_id", default=None, help="Notification ID to mark as read.")
    parser.add_argument("--all", action="store_true", help="Mark all notifications as read.")
    parser.add_argument("--list-unread", action="store_true", help="Print unread notifications and exit.")
    args = parser.parse_args()

    state_dir = Path(os.getenv("STATE_DIR", "state"))
    records = load_notifications(state_dir / "notifications.json")

    if args.list_unread:
        unread = [r for r in records if not r.read]
        print(f"Unread count: {len(unread)}")
        for item in unread:
            print(f"  - [{item.id}] ({item.category}) {item.title}")
        return 0

    if not args.all and not args.notif_id:
        print("Specify --id <notification_id>, --all, or --list-unread.", file=sys.stderr)
        return 1

    result = mark_notifications_read(
        state_dir=state_dir,
        notif_id=args.notif_id,
        mark_all=args.all,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
