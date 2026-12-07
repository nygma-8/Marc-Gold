from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
import os
from typing import Any
import urllib.error
import urllib.request


class MarketFeedError(RuntimeError):
    """Raised when a market quote cannot be fetched or validated."""


def _is_finite_positive_number(val: Any) -> bool:
    return (
        isinstance(val, (int, float))
        and not isinstance(val, bool)
        and val == val
        and abs(val) != float("inf")
        and val > 0.0
    )


def _http_get_text(url: str, timeout_sec: float = 10.0, headers: dict[str, str] | None = None) -> str:
    req_headers = {
        "User-Agent": "GoldMacroAnalystMonitor/1.0",
        "Accept": "application/json, text/plain, */*",
    }
    if headers:
        req_headers.update(headers)

    req = urllib.request.Request(url=url, headers=req_headers, method="GET")
    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
        status = resp.getcode()
        if status != 200:
            raise MarketFeedError(f"HTTP {status} from {url}")
        return resp.read().decode("utf-8")


def _extract_numeric_from_json(payload: Any, candidate_keys: list[str]) -> float | None:
    """Search common JSON response shapes for a numeric price/level."""
    if isinstance(payload, dict):
        for key in candidate_keys:
            if key in payload and _is_finite_positive_number(payload[key]):
                return float(payload[key])
        for nested_key in ("data", "quote", "result", "price", "latest"):
            if nested_key in payload:
                found = _extract_numeric_from_json(payload[nested_key], candidate_keys)
                if found is not None:
                    return found
    elif isinstance(payload, list) and payload:
        return _extract_numeric_from_json(payload[0], candidate_keys)
    return None


def _parse_quote_response(raw_text: str, candidate_keys: list[str]) -> float:
    stripped = raw_text.strip()
    if not stripped:
        raise MarketFeedError("Empty response body from market feed.")

    try:
        parsed = json.loads(stripped)
        val = _extract_numeric_from_json(parsed, candidate_keys)
        if val is not None:
            return val
    except json.JSONDecodeError:
        pass

    try:
        num = float(stripped.splitlines()[-1].strip().strip('"'))
        if _is_finite_positive_number(num):
            return num
    except ValueError:
        pass

    raise MarketFeedError("Could not parse positive numeric quote from feed response.")


def _fallback_quote(symbol: str, fallback_value: float, reason: str) -> dict[str, Any]:
    return {
        "symbol": symbol,
        "source": "FALLBACK",
        "price": float(fallback_value),
        "is_fallback": True,
        "fallback_reason": reason,
        "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
    }


def fetch_dxy_quote(
    fallback_dxy: float | None = None,
    feed_url: str | None = None,
    api_key: str | None = None,
    timeout_sec: float = 10.0,
    logger: logging.Logger | None = None,
) -> dict[str, Any]:
    """
    Fetch current U.S. Dollar Index (DXY) level from a configured endpoint.
    Validates range (60.0 to 150.0) and falls back cleanly if fallback_dxy is provided.
    """
    log = logger or logging.getLogger(__name__)
    resolved_url = (feed_url or os.getenv("DXY_FEED_URL") or "").strip()
    resolved_key = (api_key or os.getenv("MARKET_DATA_API_KEY") or "").strip()

    try:
        if not resolved_url:
            raise MarketFeedError("DXY_FEED_URL is not configured.")

        headers: dict[str, str] = {}
        if resolved_key:
            headers["Authorization"] = f"Bearer {resolved_key}"
            headers["X-API-Key"] = resolved_key

        raw = _http_get_text(resolved_url, timeout_sec=timeout_sec, headers=headers)
        dxy = _parse_quote_response(raw, ["dxy", "price", "last", "close", "value"])

        if not (60.0 <= dxy <= 150.0):
            raise MarketFeedError(f"Out-of-range DXY reading: {dxy}")

        return {
            "symbol": "DXY",
            "source": "LIVE_FEED",
            "price": dxy,
            "is_fallback": False,
            "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
        }
    except (MarketFeedError, urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError, ValueError) as exc:
        msg = f"Failed to fetch DXY quote: {exc}"
        if fallback_dxy is not None:
            log.warning("%s; using fallback %.4f", msg, fallback_dxy)
            return _fallback_quote("DXY", fallback_dxy, reason=msg)
        raise MarketFeedError(msg) from exc


def fetch_xau_usd_quote(
    fallback_xau: float | None = None,
    feed_url: str | None = None,
    api_key: str | None = None,
    timeout_sec: float = 10.0,
    logger: logging.Logger | None = None,
) -> dict[str, Any]:
    """
    Fetch current spot Gold (XAU/USD) price from a configured endpoint.
    Validates range ($500 to $20,000/oz) and falls back cleanly if fallback_xau is provided.
    """
    log = logger or logging.getLogger(__name__)
    resolved_url = (feed_url or os.getenv("XAU_USD_FEED_URL") or "").strip()
    resolved_key = (api_key or os.getenv("MARKET_DATA_API_KEY") or "").strip()

    try:
        if not resolved_url:
            raise MarketFeedError("XAU_USD_FEED_URL is not configured.")

        headers: dict[str, str] = {}
        if resolved_key:
            headers["Authorization"] = f"Bearer {resolved_key}"
            headers["X-API-Key"] = resolved_key

        raw = _http_get_text(resolved_url, timeout_sec=timeout_sec, headers=headers)
        xau = _parse_quote_response(raw, ["xau_usd", "xau", "price", "last", "close", "value"])

        if not (500.0 <= xau <= 20000.0):
            raise MarketFeedError(f"Out-of-range XAU/USD reading: {xau}")

        return {
            "symbol": "XAU/USD",
            "source": "LIVE_FEED",
            "price": xau,
            "is_fallback": False,
            "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
        }
    except (MarketFeedError, urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError, ValueError) as exc:
        msg = f"Failed to fetch XAU/USD quote: {exc}"
        if fallback_xau is not None:
            log.warning("%s; using fallback %.2f", msg, fallback_xau)
            return _fallback_quote("XAU/USD", fallback_xau, reason=msg)
        raise MarketFeedError(msg) from exc
