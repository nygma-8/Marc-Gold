from __future__ import annotations

import json
import time
from typing import Any
import urllib.error
import urllib.request


from urllib.parse import urlparse


def _is_discord_webhook(url: str) -> bool:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    return (
        host in {"discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"}
        and parsed.path.startswith("/api/webhooks/")
    )


def _format_payload(url: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not _is_discord_webhook(url):
        return payload

    guidance = payload.get("analyst_guidance")
    if isinstance(guidance, dict) and isinstance(guidance.get("recommended_action"), str):
        return {
            "username": "MARC Gold Minibot",
            "content": guidance["recommended_action"][:1900],
        }

    tier = payload.get("tier", "Alert")
    code = str(payload.get("code", "MACRO_ALERT"))
    title = str(payload.get("title", "MARC Gold Alert"))
    message = str(payload.get("message", ""))
    return {
        "username": "MARC Gold Monitor",
        "content": f"**[Tier {tier}] {title}**\n{message}\n`{code}`"[:1900],
    }


def post_webhook_with_retry(
    webhook_url: str,
    payload: dict[str, Any],
    headers: dict[str, str] | None = None,
    timeout_sec: float = 10.0,
    max_attempts: int = 3,
) -> dict[str, Any]:
    """POST JSON alert/digest payload with Retry-After and 5xx backoff retries."""
    req_headers: dict[str, str] = {
        "Content-Type": "application/json",
        "User-Agent": "GoldMacroAnalystMonitor/1.0",
    }
    if headers:
        for k, v in headers.items():
            if _is_discord_webhook(webhook_url) and k.lower() == "authorization":
                continue
            req_headers[k] = v

    body = json.dumps(_format_payload(webhook_url, payload)).encode("utf-8")
    last_error = "Unknown delivery error"

    for attempt in range(1, max_attempts + 1):
        req = urllib.request.Request(
            url=webhook_url,
            data=body,
            headers=req_headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                status = resp.getcode()
                if 200 <= status < 300:
                    return {
                        "status": "delivered",
                        "http_status": status,
                        "attempts": attempt,
                        "detail": f"HTTP {status} on attempt {attempt}",
                    }
                last_error = f"HTTP {status}"
        except urllib.error.HTTPError as exc:
            last_error = f"HTTP {exc.code}"
            if exc.code == 429 and attempt < max_attempts:
                retry_after = exc.headers.get("Retry-After") if exc.headers else None
                try:
                    wait_sec = min(5.0, max(0.25, float(retry_after))) if retry_after else 0.5 * attempt
                except ValueError:
                    wait_sec = 0.5 * attempt
                time.sleep(wait_sec)
                continue
            if exc.code not in (500, 502, 503, 504):
                break
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_error = str(exc)

        if attempt < max_attempts:
            time.sleep(0.25 * attempt)

    return {
        "status": "failed",
        "http_status": None,
        "attempts": max_attempts,
        "detail": f"Failed after {max_attempts} attempts ({last_error})",
    }
