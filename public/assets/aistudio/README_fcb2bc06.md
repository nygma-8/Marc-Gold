# Gold Macro Monitor

A standard-library Python pipeline that watches **10-Year TIPS real yields (`DFII10`)**, **DXY**, **Fed hike probabilities** and **XAU/USD support/resistance**, and emits validated JSON alerts (Tier 1-4) with cooldowns, retries and scheduled execution.

> Research tooling only. It is not trading or financial advice. Never act on data flagged stale (Tier 4 / `is_fallback=True`).

## Layout

```
gold-macro-monitor/
├── src/
│   ├── macro_monitor.py       # MacroSnapshot, AlertConfig, load_alert_config, Tier 1-4 rules
│   ├── fred_dfii10.py         # FRED DFII10 CSV fetcher (timeouts, fallback flagged)
│   ├── webhook_dispatcher.py  # payload validation, cooldowns, retry/backoff delivery
│   └── scheduled_runner.py    # --once / --loop runner, lock file, atomic state, logging
├── config/thresholds.example.json
├── tests/                     # unittest suites (52 tests)
├── docs/ARCHITECTURE.md
├── docs/AI_STUDIO_PROMPT.md   # paste into Google AI Studio to rebuild/extend
├── .env.example
└── state/ logs/               # runtime, gitignored
```

## Quick start

```bash
python -m unittest discover -s tests -t . -v      # run tests
python -m src.scheduled_runner --once             # one check (dry-run without a webhook)
python -m src.scheduled_runner --loop --interval-seconds 300
```

## Configuration

Thresholds resolve in this order: **environment variable > JSON file > dataclass default**.
Runner settings resolve as **explicit CLI flag > environment variable > default**.

| Env var | Meaning | Default |
|---|---|---|
| `MACRO_CONFIG_PATH` | JSON thresholds file (or `--config`) | none |
| `ALERT_WEBHOOK_URL` | webhook target (or `--webhook-url`) | none (dry run) |
| `MACRO_INTERVAL_SECONDS` | loop interval | 300 |
| `MACRO_STATE_DIR` / `MACRO_LOG_DIR` | state / log folders | `state` / `logs` |
| `MACRO_REAL_YIELD_MOVE_BPS` | `real_yield_move_bps_trigger` | 10.0 |
| `MACRO_REAL_YIELD_HIGH_PCT` | `real_yield_high_level_pct` | 2.95 |
| `MACRO_DXY_UPPER_BREAK` / `MACRO_DXY_LOWER_BREAK` | DXY range | 105.0 / 103.5 |
| `MACRO_FED_PROB_SHIFT_PCT` | `fed_prob_shift_pct_trigger` | 10.0 |
| `MACRO_FED_50BPS_TAIL_PCT` | `fed_50bps_tail_trigger_pct` | 10.0 |
| `MACRO_EVENT_SURPRISE_TRIGGER` | `event_surprise_trigger` | 0.20 |

Invalid input raises `ConfigError` (a `ValueError`): bad JSON, non-object JSON, unknown keys, wrong types, unparseable/NaN/inf values, negatives, `dxy_lower_break >= dxy_upper_break`, percentages above 100. An explicit `--config` path that does not exist raises `FileNotFoundError`. The runner exits with code 2 on configuration errors.

## Data-source status

| Feed | Status |
|---|---|
| 10Y real yield (FRED `DFII10`) | live adapter |
| DXY, Fed 25/50 bps probabilities, XAU/USD | **placeholders**: they fall back to prior values and mark the snapshot stale, so every run emits a Tier 4 `DATA_FEED_STALE` alert until real adapters are added in `fetch_market_snapshot` |

## Cron

```
*/5 * * * 1-5 cd /path/to/gold-macro-monitor && /usr/bin/python3 -m src.scheduled_runner --once >> logs/cron_std.log 2>&1
```
