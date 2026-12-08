from __future__ import annotations

import argparse
from dataclasses import asdict
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import sys
import time
from typing import Any

from src.channel_classifier import attach_channel_context, classify_macro_channel
from src.config_loader import load_dotenv, load_thresholds_config
from src.cot_positioning import attach_cot_context, evaluate_cot_positioning
from src.discord_notifier import NotificationCenter
from src.fred_dfii10 import fetch_latest_fred_dfii10
from src.macro_monitor import AlertConfig, MacroSnapshot, evaluate_snapshot
from src.market_feeds import (
    fetch_dxy_quote,
    fetch_public_dxy_quote,
    fetch_public_xau_usd_quote,
    fetch_xau_usd_quote,
)
from src.monthly_cycle import get_active_month_checklist
from src.webhook_dispatcher import post_webhook_with_retry


def _atomic_write_json(target: Path, data: Any) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(target)


def _load_previous_snapshot(path: Path) -> MacroSnapshot | None:
    if not path.exists():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return MacroSnapshot(**raw)
    except Exception:
        return None


def _load_cooldowns(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


def build_snapshot_from_feeds(
    prev: MacroSnapshot | None,
    extra_cfg: dict[str, Any],
    logger: logging.Logger,
) -> MacroSnapshot:
    timeout_sec = float(extra_cfg.get("request_timeout_sec", 10.0))
    stale = False

    fallback_dxy = prev.dxy_level if prev else 104.90
    fallback_xau = prev.xau_usd_price if prev else 3653.40

    fred_res = fetch_latest_fred_dfii10(
        fallback_yield_pct=prev.real_yield_10y_pct if prev else 2.89,
        timeout_sec=timeout_sec,
        logger=logger,
    )

    if (os.getenv("DXY_FEED_URL") or "").strip():
        dxy_res = fetch_dxy_quote(
            fallback_dxy=fallback_dxy,
            timeout_sec=timeout_sec,
            logger=logger,
        )
        if dxy_res["is_fallback"]:
            dxy_res = fetch_public_dxy_quote(
                fallback_dxy=fallback_dxy,
                timeout_sec=timeout_sec,
                logger=logger,
            )
    else:
        dxy_res = fetch_public_dxy_quote(
            fallback_dxy=fallback_dxy,
            timeout_sec=timeout_sec,
            logger=logger,
        )

    if (os.getenv("XAU_USD_FEED_URL") or "").strip():
        xau_res = fetch_xau_usd_quote(
            fallback_xau=fallback_xau,
            timeout_sec=timeout_sec,
            logger=logger,
        )
        if xau_res["is_fallback"]:
            xau_res = fetch_public_xau_usd_quote(
                fallback_xau=fallback_xau,
                timeout_sec=timeout_sec,
                logger=logger,
            )
    else:
        xau_res = fetch_public_xau_usd_quote(
            fallback_xau=fallback_xau,
            timeout_sec=timeout_sec,
            logger=logger,
        )

    if fred_res["is_fallback"] or dxy_res["is_fallback"] or xau_res["is_fallback"]:
        stale = True

    return MacroSnapshot(
        timestamp_utc=datetime.now(timezone.utc).isoformat(),
        real_yield_10y_pct=float(fred_res["real_yield_10y_pct"]),
        dxy_level=float(dxy_res["price"]),
        fed_hike_25bps_prob_pct=prev.fed_hike_25bps_prob_pct if prev else 91.0,
        fed_hike_50bps_prob_pct=prev.fed_hike_50bps_prob_pct if prev else 5.0,
        xau_usd_price=float(xau_res["price"]),
        xau_support=prev.xau_support if prev else float(extra_cfg.get("xau_default_support", 3630.0)),
        xau_resistance=prev.xau_resistance if prev else float(extra_cfg.get("xau_default_resistance", 3712.0)),
        event_name=prev.event_name if prev else None,
        event_surprise_bps_or_pct=None,
        data_stale_or_missing=stale if prev is None else stale,
    )


def run_once(
    alert_cfg: AlertConfig,
    extra_cfg: dict[str, Any],
    state_dir: Path,
    log_dir: Path,
    webhook_url: str,
    auth_token: str,
    logger: logging.Logger,
) -> int:
    state_dir.mkdir(parents=True, exist_ok=True)
    log_dir.mkdir(parents=True, exist_ok=True)

    lock_file = state_dir / "runner.lock"
    snapshot_file = state_dir / "latest_snapshot.json"
    cooldowns_file = state_dir / "alert_cooldowns.json"
    deliveries_file = log_dir / "alert_deliveries.jsonl"

    lock_file.write_text(str(os.getpid()), encoding="utf-8")
    try:
        prev = _load_previous_snapshot(snapshot_file)
        cooldowns = _load_cooldowns(cooldowns_file)
        current = build_snapshot_from_feeds(prev, extra_cfg, logger)
        alerts = evaluate_snapshot(current, prev, alert_cfg)

        cooldown_sec = max(60, int(extra_cfg.get("default_cooldown_minutes", 30)) * 60)
        timeout_sec = float(extra_cfg.get("request_timeout_sec", 10.0))
        now = datetime.now(timezone.utc)

        notifier = NotificationCenter(state_dir=state_dir)
        checklist = get_active_month_checklist()
        channel = classify_macro_channel(
            prev_real_yield_pct=prev.real_yield_10y_pct if prev else current.real_yield_10y_pct,
            curr_real_yield_pct=current.real_yield_10y_pct,
            prev_dxy=prev.dxy_level if prev else current.dxy_level,
            curr_dxy=current.dxy_level,
        )
        cot = evaluate_cot_positioning(
            managed_money_longs=142000,
            managed_money_shorts=104000,
            open_interest=510000,
        )
        discord_url = (os.getenv("DISCORD_WEBHOOK_URL") or "").strip() or None

        for alert in alerts:
            ckey = alert["cooldown_key"]
            last_iso = cooldowns.get(ckey)
            if last_iso:
                elapsed = (now - datetime.fromisoformat(last_iso)).total_seconds()
                if elapsed < cooldown_sec:
                    logger.info("Cooldown active for %s (%.0fs remaining)", ckey, cooldown_sec - elapsed)
                    continue

            enriched_alert = attach_cot_context(attach_channel_context(alert, channel), cot)
            if webhook_url:
                headers = {"Authorization": f"Bearer {auth_token}"} if auth_token else {}
                res = post_webhook_with_retry(webhook_url, enriched_alert, headers=headers, timeout_sec=timeout_sec)
                if res["status"] == "delivered":
                    cooldowns[ckey] = now.isoformat()
            else:
                res = {"status": "dry_run", "attempts": 0, "detail": "No ALERT_WEBHOOK_URL configured"}
                cooldowns[ckey] = now.isoformat()

            notifier.push_update(
                title=f"{checklist['active_month']} Alert: {alert.get('code', 'MACRO_ALERT')}",
                category="automated_monitor",
                details=(
                    f"Spot ~${current.xau_usd_price:,.2f} | DFII10 {current.real_yield_10y_pct:.2f}% | "
                    f"DXY {current.dxy_level:.2f} | Channel {channel.regime} | COT {cot.crowding_flag}"
                ),
                discord_webhook_url=discord_url,
            )

            with deliveries_file.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps({"timestamp": now.isoformat(), "alert": enriched_alert, "delivery": res}) + "\n")

        _atomic_write_json(snapshot_file, asdict(current))
        _atomic_write_json(cooldowns_file, cooldowns)
        logger.info(
            "Cycle complete: %d alert(s) evaluated | unread_badge=%d",
            len(alerts),
            notifier.unread_count,
        )
        return 0
    finally:
        if lock_file.exists():
            lock_file.unlink(missing_ok=True)


def main() -> int:
    load_dotenv()

    parser = argparse.ArgumentParser(description="MARC Gold scheduled macro monitor runner.")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--once", action="store_true", help="Run a single monitor cycle and exit.")
    group.add_argument("--loop", action="store_true", help="Run continuously on interval.")
    parser.add_argument("--config", default=os.getenv("CONFIG_PATH", "config/thresholds.json"))
    parser.add_argument("--webhook-url", default=os.getenv("ALERT_WEBHOOK_URL", ""))
    parser.add_argument(
        "--interval-seconds",
        type=int,
        default=int(os.getenv("MONITOR_INTERVAL_SECONDS", "300")),
    )
    args = parser.parse_args()

    state_dir = Path(os.getenv("STATE_DIR", "state"))
    log_dir = Path(os.getenv("LOG_DIR", "logs"))
    log_dir.mkdir(parents=True, exist_ok=True)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[
            logging.FileHandler(log_dir / "runner.log", encoding="utf-8"),
            logging.StreamHandler(sys.stdout),
        ],
    )
    logger = logging.getLogger("marc_gold.runner")

    try:
        alert_cfg, extra_cfg = load_thresholds_config(args.config)
    except Exception as exc:
        logger.error("Configuration error: %s", exc)
        return 2

    auth_token = (os.getenv("ALERT_WEBHOOK_AUTH_TOKEN") or "").strip()

    if args.loop:
        while True:
            run_once(alert_cfg, extra_cfg, state_dir, log_dir, args.webhook_url.strip(), auth_token, logger)
            time.sleep(max(15, args.interval_seconds))
    else:
        return run_once(alert_cfg, extra_cfg, state_dir, log_dir, args.webhook_url.strip(), auth_token, logger)


if __name__ == "__main__":
    sys.exit(main())
