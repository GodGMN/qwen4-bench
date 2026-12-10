# ChurnPulse — Customer Churn Intelligence

> **Built by Qwen 4 35B running locally, in one shot.**
> The model ran on [Tintero](https://github.com/GodGMN/tintero) with the IQ3_XXS quant, on an
> RTX 4070 (12 GB) with 32 GB of RAM. One prompt ([`PROMPT.md`](PROMPT.md)), no follow-ups,
> 41 min 29 s from start to finish. The only later changes are the Coolify deploy setup
> (`coolify.toml`, the nginx `/api` block, migrations at container start) and a daily task
> that regenerates the demo data so its dates stay current (`server/scripts/reseed.mjs`).
>
> Live demo: **https://qwen4-bench.gimeno.dev**

A production-quality customer churn management platform for a SaaS company: live analytics
dashboard, customer management, drill-down customer pages, and a rule-based churn-risk
scoring engine — all computed from real PostgreSQL records.

**Stack:** React 18 + TypeScript (Vite) · Express 4 + TypeScript (ESM) · PostgreSQL 16 ·
Docker Compose · Vitest + Supertest.

---

## Features

### Analytics dashboard
- KPIs: MRR, active customers, churn rate, revenue lost to churn, at-risk customers — each
  with a delta versus the previous equivalent period.
- Interactive charts (Recharts): MRR & active-customer trend (dual axis), monthly churn
  rate, monthly revenue loss, plan-mix donut.
- Dynamic filtering by time range (1/3/6/12 months) and plan; state lives in the URL, so
  views are shareable and back/forward work. No page reloads anywhere.
- "Top at-risk accounts" watchlist linking straight into filtered customer views.

### Customer management
- Server-side pagination, full-text search (name / email / company), status, plan and
  risk-band filters, sortable columns (name, joined, MRR, risk score), configurable page size.
- All filtering happens in SQL; the UI debounces search and reflects everything in the URL.

### Customer detail
- 60-day activity chart, subscription history timeline (upgrades / downgrades / cancellations),
  payment ledger with statuses, churn-risk score ring with per-rule point breakdown, and
  internal notes (add / delete, optimistic cache invalidation).

### Churn-risk engine (rule-based, see `server/src/services/risk.ts`)
| Signal | Points |
|---|---|
| Silent 60–119 days / 120–179 days / ≥180 days | +8 / +18 / +30 |
| Never active | +25 |
| Failed payments in last 90 days: 1 / 2 / ≥3 | +12 / +20 / +28 |
| Usage decline >50% vs prior window (milder decline) | +20 (+10) |
| Downgrade in the last 120 days | +15 each, capped at 30 |

Score is clamped to 0–100; bands: **high ≥ 45**, medium ≥ 20, low otherwise. Churned accounts
score 0 (no proactive signal needed). Every rule emits a human-readable reason shown in the UI.

---

## Quick start

Requirements: **Node ≥ 23.6** (native TypeScript execution for the shared workspace package)
and **Docker** (for PostgreSQL).

```bash
npm install          # install all workspaces
npm run setup        # start Postgres in Docker, run migrations, seed 1,200 customers
npm run dev          # API on :4000 + web app on :5173
```

Open **http://localhost:5173**.

### Everything else

```bash
npm run db:up        # Postgres only (docker compose)
npm run db:migrate   # apply migrations (idempotent, tracked in schema_migrations)
npm run db:seed      # seed 1,200 customers + 24 months of history (skips if data exists)
npm run build        # compile server (tsc) and client (vite)
npm start            # run the compiled API
npm test             # 30 automated tests: risk engine (unit) + API (integration, real DB)
npm run db:down      # stop the database container
```

### Full Docker stack (API + web + Postgres)

```bash
docker compose up --build
```

- **web** → http://localhost:5173 (nginx serving the built SPA, calling the API at :4000)
- **api** → http://localhost:4000 (runs migrations and seeds automatically on first boot)
- **postgres** → localhost:5432 (`churn` / `churn` / `churn`)

---

## Architecture

```
packages/shared   domain types, constants, risk band helpers (used by server + client)
server/           Express API (ESM, zod validation, pg pool, migrations, seed, tests)
client/           React SPA (React Router, TanStack Query, Recharts, Vite)
```

### API

| Route | Description |
|---|---|
| `GET /api/health` | Liveness probe |
| `GET /api/metrics/summary?months&plan` | KPIs + period-over-period deltas |
| `GET /api/metrics/timeseries?months&plan` | Monthly churn / MRR / revenue-loss series |
| `GET /api/metrics/plans` | Active customers + MRR per plan |
| `GET /api/customers?page&pageSize&q&status&plan&risk&sort&order` | Paginated customer search |
| `GET /api/customers/:id` | Detail: subscriptions, payments, activity, notes, risk |
| `POST /api/customers/:id/notes` | Add internal note (201) |
| `DELETE /api/notes/:id` | Delete note (204) |

All inputs are validated with zod (field-level 400 errors); unknown routes and missing
resources return JSON 404s; unexpected errors return a generic 500 without stack leaks.

### Data & performance notes
- Set-based SQL: risk signals are computed in **one** aggregate query for the whole result
  set (no N+1), pagination and sorting happen in the database.
- Composite and partial indexes support the hot paths (churned-customer scans, per-customer
  activity/payments lookups, time-window metrics).
- Metrics use a single `generate_series` calendar join per chart; no per-row round trips.
- Client caches with TanStack Query (30 s stale time), memoizes rows/charts, and mutates
  through the URL — no full-page reloads and no redundant re-renders.

### Seed data
Deterministic (`mulberry32`): **1,200 customers** across 4 plans (~20% churned), 24 months
of subscription history, monthly payments with realistic failures, **365 days** of daily
activity per customer, and internal notes. Archetypes (healthy / declining / payment-issues /
downgraders) guarantee a meaningful risk distribution.

## Environment

Copy `.env.example` if you need non-default values:

```
DATABASE_URL=postgres://churn:churn@localhost:5432/churn
PORT=4000
```

---

If a 35B model on a 12 GB gaming card can ship this in 41 minutes, imagine what we could build
together. I'm Sergio Gimeno, and I build things like this (and Tintero, which ran it) at
**[gimeno.dev](https://gimeno.dev)**.
