from __future__ import annotations

from datetime import datetime, timezone
import logging
import math
import urllib.error
import urllib.request
from typing import Any


FRED_DFII10_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFII10"


class FredFetchError(RuntimeError):
    """Raised when DFII10 CSV data cannot be retrieved or parsed."""


def parse_fred_dfii10_csv(csv_text: str) -> list[tuple[str, float]]:
    """Parse FRED DFII10 CSV rows, skipping '.' missing prints and malformed lines."""
    observations: list[tuple[str, float]] = []
    lines = csv_text.strip().splitlines()
    for line in lines[1:]:
        stripped = line.strip()
        if not stripped:
            continue
        parts = stripped.split(",")
        if len(parts) < 2:
            continue
        obs_date = parts[0].strip()
        raw_val = parts[1].strip()
        if not obs_date or not raw_val or raw_val == ".":
            continue
        try:
            val = float(raw_val)
        except ValueError:
            continue
        if math.isfinite(val):
            observations.append((obs_date, val))
    return observations


def fetch_latest_fred_dfii10(
    fallback_yield_pct: float | None = None,
    timeout_sec: float = 10.0,
    logger: logging.Logger | None = None,
    url: str = FRED_DFII10_URL,
) -> dict[str, Any]:
    """Fetch latest valid DFII10 observation from FRED CSV, walking backward past '.' rows."""
    log = logger or logging.getLogger(__name__)
    try:
        req = urllib.request.Request(
            url=url,
            headers={
                "User-Agent": "GoldMacroAnalystMonitor/1.0",
                "Accept": "text/csv, text/plain",
            },
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            status = resp.getcode()
            if status != 200:
                raise FredFetchError(f"HTTP {status} from FRED DFII10 endpoint.")
            csv_text = resp.read().decode("utf-8")

        observations = parse_fred_dfii10_csv(csv_text)
        if len(observations) < 2:
            raise FredFetchError("FRED CSV returned fewer than 2 valid numeric observations.")

        latest_date, latest_val = observations[-1]
        prev_date, prev_val = observations[-2]
        move_bps = round((latest_val - prev_val) * 100.0, 1)

        return {
            "series_id": "DFII10",
            "source": "FRED_CSV",
            "observation_date": latest_date,
            "previous_date": prev_date,
            "real_yield_10y_pct": latest_val,
            "previous_yield_10y_pct": prev_val,
            "move_bps": move_bps,
            "is_fallback": False,
            "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
        }
    except (FredFetchError, urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError, ValueError) as exc:
        msg = f"Failed to fetch FRED DFII10 CSV: {exc}"
        if fallback_yield_pct is not None:
            log.warning("%s; using fallback %.4f", msg, fallback_yield_pct)
            return {
                "series_id": "DFII10",
                "source": "FALLBACK",
                "observation_date": "fallback",
                "previous_date": "fallback",
                "real_yield_10y_pct": float(fallback_yield_pct),
                "previous_yield_10y_pct": float(fallback_yield_pct),
                "move_bps": 0.0,
                "is_fallback": True,
                "fallback_reason": msg,
                "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
            }
        raise FredFetchError(msg) from exc
