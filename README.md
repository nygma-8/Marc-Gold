# MARC Gold — Gold Macro Monitor

An interactive web console and Python automation pipeline watching **10-Year TIPS real yields (`DFII10`)**, **DXY**, **Fed hike probabilities**, and **XAU/USD support/resistance**, emitting validated Tier 1–4 alerts, Gold & Fed Minibot digests (`10y`, `5y`, `2026`), webhook dispatches (including Discord webhook formatting), and direct Gmail delivery.

> Research tooling only. It is not trading or financial advice. Never act on data flagged stale (Tier 4 / `is_fallback=True`).

## Layout

```text
gold-macro-monitor/
├── config/
│   └── thresholds.json
├── logs/
│   ├── alert_deliveries.jsonl
│   └── runner.log
├── src/
│   ├── __init__.py
│   ├── config_loader.py
│   ├── fred_dfii10.py
│   ├── macro_monitor.py
│   ├── market_feeds.py
│   ├── minibot_digest.py
│   ├── scheduled_runner.py
│   └── webhook_dispatcher.py
├── state/
│   ├── alert_cooldowns.json
│   ├── latest_snapshot.json
│   └── runner.lock
├── tests/
│   ├── __init__.py
│   ├── marketAndConfig.test.ts
│   ├── test_fred_dfii10.py
│   ├── test_market_and_config.py
│   ├── test_minibot_digest.py
│   └── test_webhook_dispatcher.py
├── .env.example
├── .gitignore
├── README.md
└── server.ts
```

## Quick start

```bash
# Web dashboard + Express API (port 3000)
npm run dev
npm test

# Python pipeline & unit tests
python3 -m unittest discover -s tests -t . -v
python3 -m src.scheduled_runner --once
python3 -m src.minibot_digest --timeframe 2026
```

## Delivery Channels

- **Direct Gmail Delivery**: Sign in with Google inside the **Alerts & Webhooks** or **Gold & Fed Minibot** email confirmation modal to send alerts or digests directly via Gmail API (`https://www.googleapis.com/auth/gmail.send`).
- **Webhooks & Discord**: Set `ALERT_WEBHOOK_URL` in `.env` or test a URL in **Alerts & Webhooks**. Discord channel webhooks (`https://discord.com/api/webhooks/...`) are formatted automatically.
