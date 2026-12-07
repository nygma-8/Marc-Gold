from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
from typing import Any

from src.channel_classifier import (
    ChannelClassification,
    attach_channel_context,
    classify_macro_channel,
)
from src.config_loader import load_dotenv, load_thresholds_config
from src.cot_positioning import (
    CotAssessment,
    attach_cot_context,
    evaluate_cot_positioning,
)
from src.discord_notifier import NotificationCenter
from src.monthly_cycle import get_active_month_checklist
from src.webhook_dispatcher import post_webhook_with_retry


LIVE_AND_SHORT_GOLD_VIDEOS: list[dict[str, Any]] = [
    {
        "title": "Yahoo Finance 24/7 Stream: Daily Market Coverage & more",
        "channel": "Yahoo Finance",
        "type": "live",
        "duration_minutes": None,
        "url": "http://www.youtube.com/watch?v=KQp-e_XQnDE",
    },
    {
        "title": "Gold & Silver Urgent Update – Gold Price Analysis | What Trump Told Kevin Warsh #gold",
        "channel": "Click & Learn",
        "type": "short_video",
        "duration_minutes": 1.42,
        "published_date": "2026-12-05",
        "url": "http://www.youtube.com/watch?v=7j0Dxh0QyM0",
    },
    {
        "title": "XAUUSD Gold Technical Analysis 7 to 11 December 2026",
        "channel": "Sangam Agarwal forex",
        "type": "video",
        "duration_minutes": 10.28,
        "published_date": "2026-12-05",
        "url": "http://www.youtube.com/watch?v=wMOWv40BOTI",
    },
    {
        "title": "Gold price forecast 2026: What Wall Street sees",
        "channel": "Yahoo Finance",
        "type": "video",
        "duration_minutes": 10.45,
        "published_date": "2026-03-10",
        "url": "http://www.youtube.com/watch?v=sSn4OeE38rY",
    },
    {
        "title": "Gold and Silver Price Today: December 6, 2026 | Gold Surges, Silver Next? | Money Insider",
        "channel": "Money Insider",
        "type": "video",
        "duration_minutes": 3.53,
        "published_date": "2026-12-06",
        "url": "http://www.youtube.com/watch?v=TCDRs5sEcpM",
    },
    {
        "title": "If You’re Waiting for Gold to Fall Further, WATCH THIS",
        "channel": "TNB Reports",
        "type": "video",
        "duration_minutes": 29.35,
        "published_date": "2026-12-04",
        "url": "http://www.youtube.com/watch?v=AAD4xn63L3A",
    },
    {
        "title": "Gold Price in December: 7 Dates That Could Shake Gold #gold",
        "channel": "Click & Learn",
        "type": "short_video",
        "duration_minutes": 1.12,
        "published_date": "2026-12-01",
        "url": "http://www.youtube.com/watch?v=9_P4PLNPW6w",
    },
]


def filter_videos_by_max_duration(
    videos: list[dict[str, Any]],
    max_minutes: float = 30.0,
    include_live: bool = True,
) -> list[dict[str, Any]]:
    """
    Keep videos with duration_minutes <= max_minutes.
    Live streams (type == 'live' or duration_minutes is None) are included when include_live=True.
    """
    if max_minutes < 0:
        raise ValueError("max_minutes must be non-negative.")

    filtered: list[dict[str, Any]] = []
    for item in videos:
        video_type = str(item.get("type", "")).strip().lower()
        duration = item.get("duration_minutes")

        if video_type == "live" or duration is None:
            if include_live:
                filtered.append(item)
            continue

        if isinstance(duration, (int, float)) and not isinstance(duration, bool):
            if float(duration) <= max_minutes:
                filtered.append(item)

    return filtered


def load_recent_monthly_events(state_dir: str | Path, active_month: str) -> list[dict[str, Any]]:
    """Read optional monthly_events.json from STATE_DIR filtered to the active month."""
    events_file = Path(state_dir) / "monthly_events.json"
    if not events_file.exists():
        return []
    try:
        raw = json.loads(events_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    if not isinstance(raw, list):
        return []
    return [
        entry
        for entry in raw
        if isinstance(entry, dict) and entry.get("month_label", active_month) == active_month
    ]


def build_timeframe_summaries(as_of_utc: datetime | None = None) -> dict[str, dict[str, Any]]:
    dt = as_of_utc or datetime.now(timezone.utc)
    active_month = dt.strftime("%B %Y")
    active_year = str(dt.year)

    current_summary = {
        "label": f"Current Year ({active_year}) & Active Month ({active_month})",
        "scale": "5.5 / 10 (Contested Repricing / Tug-of-War)",
        "index_note": (
            f"Evaluates {active_year} cycle swings (~$5,589/oz Jan peak to ~$3,783.30 live strip) alongside "
            f"{active_month}'s recurring macro releases (NFP, CPI, Core PCE, ISM PMIs, FOMC, and weekly CFTC COT)."
        ),
        "gold_summary": (
            "Gold balances central-bank/safe-haven demand against 10Y TIPS real yields and DXY; "
            "energy/geopolitical shocks lift gold most reliably when real yields remain capped."
        ),
        "fed_summary": (
            "Tracks the active FOMC policy rate path, forward dot-plot projections, and each month's "
            "labor and inflation prints to gauge whether rate-hike pressure or easing expectations dominate."
        ),
        "sources": [
            "Federal Reserve (federalreserve.gov) & FRED 10Y TIPS Real Yield (DFII10)",
            "BLS (NFP, CPI, PPI), BEA (Core PCE, GDP), CME FedWatch & CFTC COT",
            'Yahoo Finance — Gold quote (3,783.30, +0.33%) & "3 Gold Stocks To Watch In December 2026" (Dec 6, 2026)',
        ],
    }

    return {
        "10y": {
            "label": "10-Year Window (Rolling Multi-Decade / ~2016–2026)",
            "scale": "8.5 / 10 (Secular Expansion Regime)",
            "index_note": "Captures the 10-year structural expansion from ~$1,250/oz (2016) to the ~$5,589/oz peak (Jan 2026) and subsequent repricing.",
            "gold_summary": (
                "Gold evolved from a cyclical crisis hedge into a core structural reserve asset "
                "amid rising sovereign debt, shifting real yields, and central bank diversification."
            ),
            "fed_summary": (
                "Spanned zero-bound accommodation, post-pandemic rate hikes, easing expectations, and "
                "renewed hawkish repricing—showing forward policy expectations lead spot price shifts."
            ),
            "sources": [
                "Al Jazeera (Feb 8, 2026) — Gold prices & global reserve trends",
                "Federal Reserve — FOMC statements, dot plots & FRED (DFII10)",
                "World Gold Council, Bloomberg & Yahoo Finance",
            ],
        },
        "5y": {
            "label": "5-Year Window (Rolling 5Y Structural & Rate Cycle)",
            "scale": "7.5 / 10 (High-Volatility Structural Bull + Repricing)",
            "index_note": "Covers post-2020 inflation/tightening, 2022+ central bank buying, 2024–2025 surge, and 2026 volatility.",
            "gold_summary": (
                "Structural central-bank accumulation buffered dips during tighter monetary phases, "
                "while energy/inflation shocks and rate repricing drove sharp two-way swings."
            ),
            "fed_summary": (
                "Higher policy rates raised the opportunity cost of non-yielding bullion, making "
                "real-yield direction and USD liquidity the primary short-term governors."
            ),
            "sources": [
                "Federal Reserve — FEDS Notes on gold vs. Treasury reserves (Sept 3, 2026)",
                "Invesco EMEA — Structural & macro gold drivers (Nov 25, 2026)",
                "CFTC Disaggregated COT & CME FedWatch",
            ],
        },
        "current": current_summary,
        "2026": current_summary,
    }


TIMEFRAME_SUMMARIES: dict[str, dict[str, Any]] = build_timeframe_summaries()


def render_digest_with_meta(
    timeframe: str,
    env_status: dict[str, bool],
    state_dir: str | Path = "state",
    videos: list[dict[str, Any]] | None = None,
    max_video_minutes: float = 30.0,
    include_live_videos: bool = True,
    channel_info: ChannelClassification | None = None,
    cot_info: CotAssessment | None = None,
    as_of_utc: datetime | None = None,
) -> tuple[str, dict[str, Any]]:
    dt = as_of_utc or datetime.now(timezone.utc)
    summaries = build_timeframe_summaries(dt)
    key = timeframe.lower().strip()
    if key not in summaries:
        raise ValueError(f"Unsupported timeframe '{timeframe}'. Choose from: 10y, 5y, current, 2026.")

    item = summaries[key]
    active_month = dt.strftime("%B %Y")
    checklist = get_active_month_checklist(dt)
    monthly_events = load_recent_monthly_events(state_dir, active_month)

    configured_keys = ", ".join(k for k, present in env_status.items() if present)
    env_line = (
        configured_keys or "none detected"
        if env_status.get("ALERT_WEBHOOK_URL")
        else (
            "Dry-run preview (set ALERT_WEBHOOK_URL, ALERT_WEBHOOK_AUTH_TOKEN, "
            "MONITOR_INTERVAL_SECONDS, STATE_DIR, LOG_DIR, CONFIG_PATH, FRED_API_KEY "
            "in your .env or AI Studio modal when ready to dispatch)"
        )
    )
    selected_videos = filter_videos_by_max_duration(
        videos if videos is not None else LIVE_AND_SHORT_GOLD_VIDEOS,
        max_minutes=max_video_minutes,
        include_live=include_live_videos,
    )
    resolved_channel = channel_info or classify_macro_channel(
        prev_real_yield_pct=2.95,
        curr_real_yield_pct=2.89,
        prev_dxy=105.20,
        curr_dxy=104.90,
    )
    resolved_cot = cot_info or evaluate_cot_positioning(
        managed_money_longs=142000,
        managed_money_shorts=104000,
        open_interest=510000,
    )

    lines = [
        f"=== GOLD & FED MINIBOT DIGEST | {item['label']} ===",
        f"Scale / Index  : {item['scale']}",
        f"Price Context  : {item['index_note']}",
        f"Macro Channel  : {resolved_channel.regime} ({resolved_channel.gold_bias}) — {resolved_channel.summary}",
        f"CFTC COT       : {resolved_cot.regime} ({resolved_cot.risk_profile}) — {resolved_cot.summary}",
        f"Monthly Cycle  : {active_month} ({len(checklist['recurring_catalysts'])} recurring catalyst tracks active)",
        f"Fundamentals   : {item['gold_summary']}",
        f"Fed Policy Arc : {item['fed_summary']}",
    ]

    if monthly_events:
        lines.append("Logged Monthly Triggers:")
        for ev in monthly_events:
            lines.append(f"  - [{ev.get('policy_tilt', 'EVENT')}] {ev.get('headline', '')}")

    lines.append("Citations      :")
    for src in item["sources"]:
        lines.append(f"  - {src}")

    lines.append(f"Videos (<= {max_video_minutes:g}m) :")
    if selected_videos:
        for vid in selected_videos:
            dur = vid.get("duration_minutes")
            dur_label = "LIVE" if vid.get("type") == "live" or dur is None else f"{float(dur):.1f}m"
            lines.append(f"  - [{dur_label}] {vid['title']} ({vid['channel']}) — {vid['url']}")
    else:
        lines.append("  - None matching filter")

    lines.append(f"Env Vars Set   : {env_line}")

    meta = {
        "timeframe": key,
        "active_month": active_month,
        "channel_info": resolved_channel,
        "cot_info": resolved_cot,
        "monthly_events_count": len(monthly_events),
    }
    return "\n".join(lines), meta


def render_digest(
    timeframe: str,
    env_status: dict[str, bool],
    videos: list[dict[str, Any]] | None = None,
    max_video_minutes: float = 30.0,
    include_live_videos: bool = True,
    channel_info: ChannelClassification | None = None,
    cot_info: CotAssessment | None = None,
    state_dir: str | Path = "state",
    as_of_utc: datetime | None = None,
) -> str:
    digest_text, _ = render_digest_with_meta(
        timeframe=timeframe,
        env_status=env_status,
        state_dir=state_dir,
        videos=videos,
        max_video_minutes=max_video_minutes,
        include_live_videos=include_live_videos,
        channel_info=channel_info,
        cot_info=cot_info,
        as_of_utc=as_of_utc,
    )
    return digest_text


def main() -> int:
    load_dotenv()

    parser = argparse.ArgumentParser(description="Evergreen minibot digest for 10y, 5y, and current month/year.")
    parser.add_argument(
        "--timeframe",
        choices=["10y", "5y", "current", "2026"],
        default="current",
        help="Timeframe to summarize: 10y, 5y, current, or 2026 (default: current).",
    )
    parser.add_argument(
        "--max-video-minutes",
        type=float,
        default=30.0,
        help="Maximum non-live video duration in minutes (default: 30.0).",
    )
    parser.add_argument(
        "--exclude-live",
        action="store_true",
        help="Exclude live streams from the filtered video list.",
    )
    parser.add_argument(
        "--post-webhook",
        action="store_true",
        help="Post the rendered digest payload to ALERT_WEBHOOK_URL if set.",
    )
    parser.add_argument(
        "--navigator",
        choices=["all", "start", "indicators", "analysis"],
        default=None,
        help="Show the guided Navigator Panel (where to start, indicator guide, or analysis guide).",
    )
    parser.add_argument(
        "--with-navigator",
        action="store_true",
        help="Append the quick-start Navigator steps below the digest output.",
    )
    args = parser.parse_args()

    if args.navigator:
        from src.navigator_panel import render_navigator_panel

        print(render_navigator_panel(args.navigator))
        return 0

    config_path = os.getenv("CONFIG_PATH", "config/thresholds.json")
    state_dir = os.getenv("STATE_DIR", "state")
    _, _ = load_thresholds_config(config_path)

    tracked_vars = [
        "ALERT_WEBHOOK_URL",
        "ALERT_WEBHOOK_AUTH_TOKEN",
        "MONITOR_INTERVAL_SECONDS",
        "STATE_DIR",
        "LOG_DIR",
        "CONFIG_PATH",
        "FRED_API_KEY",
    ]
    env_status = {var: bool((os.getenv(var) or "").strip()) for var in tracked_vars}

    channel_info = classify_macro_channel(
        prev_real_yield_pct=2.95,
        curr_real_yield_pct=2.89,
        prev_dxy=105.20,
        curr_dxy=104.90,
    )
    cot_info = evaluate_cot_positioning(
        managed_money_longs=142000,
        managed_money_shorts=104000,
        open_interest=510000,
    )

    digest_text, meta = render_digest_with_meta(
        args.timeframe,
        env_status,
        state_dir=state_dir,
        max_video_minutes=args.max_video_minutes,
        include_live_videos=not args.exclude_live,
        channel_info=channel_info,
        cot_info=cot_info,
    )
    if args.with_navigator:
        from src.navigator_panel import render_navigator_panel

        digest_text = f"{digest_text}\n\n{render_navigator_panel('start')}"
    print(digest_text)

    if args.post_webhook:
        webhook_url = (os.getenv("ALERT_WEBHOOK_URL") or "").strip()
        if not webhook_url:
            print("ALERT_WEBHOOK_URL is not set; skipped webhook post.", file=sys.stderr)
            return 1

        headers: dict[str, str] = {}
        auth_token = (os.getenv("ALERT_WEBHOOK_AUTH_TOKEN") or "").strip()
        if auth_token:
            headers["Authorization"] = f"Bearer {auth_token}"

        payload: dict[str, Any] = {
            "schema_version": "1.0",
            "alert_id": f"minibot-digest-{meta['timeframe']}-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}",
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "tier": "Tier 1",
            "rule_id": f"MINIBOT_DIGEST_{meta['timeframe'].upper()}",
            "market_context": {
                "symbol": "XAU/USD",
                "spot_price": 3783.30,
                "support_zone": 3630.00,
                "resistance_zone": 3712.00,
                "real_yield_10y_pct": 2.89,
                "dxy": 104.90,
                "fed_25bps_prob_pct": 91.0,
                "fed_50bps_prob_pct": 5.0,
            },
            "trigger": {
                "metric": "monthly_and_timeframe_digest",
                "previous_value": None,
                "current_value": meta["active_month"],
                "threshold": f"<= {args.max_video_minutes:g}m",
            },
            "analyst_guidance": {
                "bias_impact": meta["channel_info"].gold_bias,
                "recommended_action": digest_text,
                "cooldown_minutes": 0,
            },
        }
        payload = attach_channel_context(payload, meta["channel_info"])
        payload = attach_cot_context(payload, meta["cot_info"])
        result = post_webhook_with_retry(webhook_url=webhook_url, payload=payload, headers=headers)
        notifier = NotificationCenter(state_dir=state_dir)
        notif_result = notifier.push_update(
            title=f"Gold & Fed Digest ({meta['active_month']} | {meta['timeframe']})",
            category="minibot_digest",
            details=(
                f"Channel: {meta['channel_info'].regime} | "
                f"COT: {meta['cot_info'].crowding_flag} ({meta['cot_info'].net_pct_of_oi:+.2f}% OI)"
            ),
            discord_webhook_url=os.getenv("DISCORD_WEBHOOK_URL") or None,
        )
        print(json.dumps({"webhook": result, "notification": notif_result}, indent=2))

    return 0


if __name__ == "__main__":
    sys.exit(main())
