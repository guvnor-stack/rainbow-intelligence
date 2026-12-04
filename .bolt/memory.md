# Project memory

## Product intent & audience

- **49ja Rainbow Intelligence** — research/signal-analysis platform for the 49ja Rainbow game (numbers 0–9, Red/Green/Blue colours).
- Audience: a single operator/analyst monitoring draws, streaks, and signal performance; not a betting product.
- Scope boundaries: analysis only — no betting or auto-wager placement. No invented historical results; synthetic data must be clearly labeled as demo.

## Brand personality & voice

- Professional, premium, data-driven; analytical tone in UI copy (transparent heuristics, clear labeling).
- Trust is central: always distinguish "Demo data" vs "Verified" results in UI.

## Visual design & UX direction

- Dark, premium dashboard aesthetic with Tailwind.
- 10+ pages/routes: Overview, Historical Results, Colour Analysis (R/G/B), Rainbow Distribution, Streak Monitor, Signal Generation, Signal Verification, Strategy Performance, Discord Notifications, Bot & System Logs, plus a new **Historical Data Import** page.
- Import page UX: CSV/XLSX/PDF upload → validation with duplicate/conflict/gap detection → preview-then-confirm flow → import history log.
- Mobile-first for iPhone: bottom navigation on mobile, sidebar on desktop, safe-area padding, horizontal-scroll stat cards.
- Amber badge = demo data; green badge = verified; standing disclaimer banner app-wide.
- Lucide React icons; `@/` path alias (per `.bolt/prompt` conventions).

## Decisions, constraints & rationale

- Stack: Vite + React + TypeScript; data via Supabase (already wired).
- Supabase tables: `draws`, `signals`, `strategies`, `strategy_stats`, notification settings, `bot_status`, `logs` — RLS enabled. Note: `window` is a reserved Postgres column name (avoid it).
- Draws carry `source` ('demo'|'live') and `verified` flag; live writes upsert by `period_id` for idempotency.
- Signals are heuristic proposals, manually saveable, then verified won/lost when the matching `period_id` draw arrives; strategy stats recompute from resolved signals.
- Discord integration: webhook URL + per-event toggles in DB; alerts for new signals, win/loss, 4+ colour streaks.
- Realtime via Supabase subscriptions — frontend needs no changes when the worker writes live data.
- **Live data source confirmed:** official KuroSoft endpoint verified working, returning real Bet9ja draw IDs and numbers. No need for scraping the 49ja page.
- **Historical Data Import built and applied to DB:** file upload with validation (duplicates/conflicts/gaps), preview-then-confirm, import history. Import runs have a live-sync status concept pending.
- **Planned backend (not yet built):** Python worker on Render doing collect → write → verify signals → heartbeat/notify; plus syncing the historical import with the live feed.

## Open questions & assumptions

- **Remaining work (deferred — user hit free-plan token limit until the 1st):** live-sync status panel, wiring sync into the Python backend, navigation updates for the new pages, building the worker itself.
- Signal heuristics are provisional; user may want custom strategy rules later.
- Assumed single-user access (no auth layer beyond RLS so far) — may need Supabase auth if multi-user.