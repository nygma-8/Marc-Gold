![MARC Gold Banner](public/assets/aistudio/image_8538dc18.png)

# MARC Gold (`gold-macro-monitor`)

> **Live XAU/USD price action, real yields, Fed policy & macro wire—unified in one high-contrast desk.**

**MARC Gold** monitors how gold (`XAU/USD` / `GC=F`) responds to real interest rates (`DFII10`), dollar momentum (`DXY`), rate-hike expectations, CFTC positioning, and breaking macro headlines across multi-year (`10y`, `5y`) and active monthly (`current`) windows.

---

## How the Macro Engine Flows

1. **Ingest & Verify:** Pulls live market feeds (`GC=F`, `DFII10`, `DXY`, rate probabilities) and macro coverage alongside integrity checks so stale or fallback states stay transparent.
2. **Classify the Regime:** Evaluates cross-asset channels (`RATES_HEADWIND`, `SAFE_HAVEN_TAILWIND`, `MIXED_TUG_OF_WAR`), CFTC Disaggregated COT positioning, and monthly catalysts (`NFP`, `CPI`, `Core PCE`, `ISM`, `FOMC`).
3. **Evaluate & Alert:** Runs threshold rules with direction-scoped cooldowns and deduplication, surfacing live alerts and unread notifications while dispatching digests/alerts via webhook/Discord or email.
4. **Follow Along on the Wire:** Pairs a responsive `XAU/USD` (`GC=F`) chart (`Area` / `Candles`, `15m`/`1H`/`4H`/`1D`, session high/low cues, Wire Sync pulse) with incoming macro headlines and interactive snapshot/navigator controls so you can watch price action react as news hits.

---

## What You Can Do With It

* **Track Spot Gold in Motion:** Switch timeframes (`15m`, `1H`, `4H`, `1D`) and chart views (`Area` vs `Candles`) alongside live news wire updates, pulsing spot readouts, and sync pulses.
* **Read the Macro Backdrop:** Compare 10-year TIPS real yields, `DXY`, Fed hike probabilities, cross-asset channel regimes, and COT positioning at a glance.
* **Simulate Scenarios Fast:** Test rate shocks, dollar breaks, or gold support/resistance levels using built-in presets and snapshot evaluation without touching live rule logic.
* **Stay Notified Without Noise:** Keep track of unread alerts, 30-minute direction-scoped cooldown windows, and multi-timeframe digests (`10y`, `5y`, `current`).

---

## Project Layout

```text
gold-macro-monitor/
├── config/
│   └── thresholds.json             # AlertConfig bounds, levels, cooldown & timeout defaults
├── public/
│   └── assets/                     # Visual assets including documentation & bullion media
├── src/
│   ├── components/                 # React desk UI (Monitor, LiveXauChart, DailyArticlesView, Minibot, Alerts, Playbook, Runner)
│   ├── engine/                     # Shared TS macro evaluator, channel/COT classifiers, digests & navigator
│   ├── server/                     # Node/Express adapters (FRED DFII10, Yahoo GC=F / DX-Y.NYB, RSS/og:image wire)
│   ├── types/                      # Shared TypeScript interfaces
│   ├── channel_classifier.py       # Python cross-asset channel classifier
│   ├── config_loader.py            # .env & thresholds.json loader/validator
│   ├── cot_positioning.py          # CFTC Disaggregated COT regime classifier
│   ├── discord_notifier.py         # NotificationCenter & Discord embed delivery
│   ├── fred_dfii10.py              # FRED DFII10 CSV fetcher with safe fallback flagging
│   ├── macro_monitor.py            # Core Tier 1-4 evaluation engine
│   ├── market_feeds.py             # Custom & public Yahoo (GC=F / DX-Y.NYB) market feed adapters
│   ├── minibot_digest.py           # Multi-timeframe digest CLI & video filtering
│   ├── monthly_cycle.py            # Evergreen monthly catalyst checklist & logger
│   ├── navigator_panel.py          # Desk Quick Navigator CLI/API helper
│   ├── notifications_api.py        # Local unread notification badge endpoints
│   ├── scheduled_runner.py         # --once / --loop Python monitor runner
│   └── webhook_dispatcher.py       # Payload schema validator, cooldowns & retry/backoff delivery
├── tests/                          # 22 TypeScript/UI layout tests & 34+ Python unittest checks
├── DESIGN.md                       # Locked visual tokens & layout invariants
├── .env.example                    # Environment variable template (never commit .env)
└── server.ts                       # Express + Vite server (port 3000)
```

---

## Quick Start & Verification

* **Run the App & Backend:** Launch the web UI alongside your Python runner/digest/notification pipeline with environment variables configured from `.env.example` (never commit `.env` or live webhook/email credentials).

```bash
# Web dashboard + Express API (port 3000)
npm run dev
npm run lint
npm run build
npm test

# Python pipeline & unit tests
python3 -m unittest discover -s tests -t . -v
python3 -m src.scheduled_runner --once
python3 -m src.minibot_digest --timeframe current
```

* **Delivery Channels:**
  * **Direct Gmail Delivery:** Sign in with Google inside the **Alerts & Webhooks** or **Gold & Fed Minibot** email confirmation modal to send alerts or digests directly via Gmail API.
  * **Webhooks & Discord:** Set `ALERT_WEBHOOK_URL` or `DISCORD_WEBHOOK_URL` in `.env` (or test in **Alerts & Webhooks**). Public website homepages are safely guarded into Dry Run mode.

> **Research & Monitoring Notice:** MARC Gold is built for macroeconomic tracking and research, not financial or investment advice. Always verify feed freshness and integrity badges before making decisions.
