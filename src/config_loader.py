from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from src.macro_monitor import AlertConfig


def load_dotenv(dotenv_path: str | Path = ".env", override: bool = False) -> dict[str, str]:
    """Load simple KEY=VALUE lines from a .env file into os.environ."""
    path = Path(dotenv_path)
    loaded: dict[str, str] = {}
    if not path.exists():
        return loaded

    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):].strip()

        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()

        # Strip matching single/double quotes when unescaped
        if len(val) >= 2 and val[0] == val[-1] and val[0] in {"'", '"'}:
            val = val[1:-1]

        if not key:
            continue
        if override or key not in os.environ:
            os.environ[key] = val
        loaded[key] = val

    return loaded


def load_thresholds_config(config_path: str | Path = "config/thresholds.json") -> tuple[AlertConfig, dict[str, Any]]:
    """Return an AlertConfig instance plus extra runtime settings from JSON."""
    path = Path(config_path)
    defaults: dict[str, Any] = {
        "xau_default_support": 3630.0,
        "xau_default_resistance": 3712.0,
        "default_cooldown_minutes": 30,
        "request_timeout_sec": 10.0,
    }
    if not path.exists():
        return AlertConfig(), defaults

    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"Threshold config at {path} must be a JSON object.")

    alert_fields = {f.name for f in AlertConfig.__dataclass_fields__.values()}
    filtered_alert_kwargs: dict[str, Any] = {}
    extra = dict(defaults)

    for k, v in data.items():
        if k in alert_fields:
            filtered_alert_kwargs[k] = v
        else:
            extra[k] = v

    return AlertConfig(**filtered_alert_kwargs), extra
