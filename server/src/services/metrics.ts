import type { MetricsSummary, MetricsQuery, PlanBreakdown, TimeseriesPoint } from "@churn/shared";
import { AT_RISK_SCORE_THRESHOLD } from "@churn/shared";
import { query } from "../db/pool.js";
import { getScoredCustomers } from "./customers.js";

const MONTHS_MS = 30.44 * 86_400_000;

function monthsAgoIso(months: number): string {
  return new Date(Date.now() - months * MONTHS_MS).toISOString();
}

/** MRR + active customer count at a point in time, from subscription history. */
async function snapshotAt(dateIso: string, plan?: string): Promise<{ active: number; mrrCents: number }> {
  const { rows } = await query<{ active: number; mrr: string }>(
    `SELECT COUNT(*)::int AS active, COALESCE(SUM(s.mrr_cents), 0) AS mrr
     FROM subscriptions s
     JOIN plans p ON p.id = s.plan_id
     WHERE s.started_at::date <= $1::date
       AND (s.ended_at IS NULL OR s.ended_at >= $1::date)
       AND ($2::text IS NULL OR p.name = $2)`,
    [dateIso, plan ?? null],
  );
  return { active: rows[0].active, mrrCents: Number(rows[0].mrr) };
}

async function churnWindow(
  startIso: string,
  endIso: string,
  plan?: string,
): Promise<{ churns: number; revenueLossCents: number }> {
  const { rows } = await query<{ churns: number; loss: string }>(
    `SELECT COUNT(*)::int AS churns, COALESCE(SUM(ls.mrr_cents), 0) AS loss
     FROM customers c
     LEFT JOIN LATERAL (
       SELECT s.mrr_cents, s.plan_id
       FROM subscriptions s
       WHERE s.customer_id = c.id
       ORDER BY s.started_at DESC, s.id DESC
       LIMIT 1
     ) ls ON TRUE
     JOIN plans p ON p.id = ls.plan_id
     WHERE c.status = 'churned'
       AND c.churned_at >= $1::timestamptz
       AND c.churned_at < $2::timestamptz
       AND ($3::text IS NULL OR p.name = $3)`,
    [startIso, endIso, plan ?? null],
  );
  return { churns: rows[0].churns, revenueLossCents: Number(rows[0].loss) };
}

async function newCustomers(startIso: string, endIso: string): Promise<number> {
  const { rows } = await query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM customers
     WHERE created_at >= $1::timestamptz AND created_at < $2::timestamptz`,
    [startIso, endIso],
  );
  return rows[0].n;
}

async function atRiskCount(plan?: string): Promise<number> {
  const all = await getScoredCustomers();
  return all.filter(
    (c) => c.status === "active" && c.riskScore >= AT_RISK_SCORE_THRESHOLD && (!plan || c.plan === plan),
  ).length;
}

export async function getSummary(q: MetricsQuery): Promise<MetricsSummary> {
  const months = Math.min(12, Math.max(1, q.months));
  const plan = q.plan;

  const nowIso = new Date().toISOString();
  const windowStart = monthsAgoIso(months);
  const prevStart = monthsAgoIso(months * 2);

  const [snapshot, prevSnapshot, prevPrevSnapshot, cur, prev, created, atRisk] = await Promise.all([
    snapshotAt(nowIso, plan),
    snapshotAt(windowStart, plan),
    snapshotAt(prevStart, plan),
    churnWindow(windowStart, nowIso, plan),
    churnWindow(prevStart, windowStart, plan),
    newCustomers(windowStart, nowIso),
    atRiskCount(plan),
  ]);

  const activeAtStart = prevSnapshot.active;
  const churnRate = activeAtStart > 0 ? cur.churns / activeAtStart : 0;
  const prevChurnRate =
    prevPrevSnapshot.active > 0 ? prev.churns / prevPrevSnapshot.active : null;

  const delta = (curVal: number, prevVal: number | null): number | null =>
    prevVal === null || prevVal === 0 ? null : (curVal - prevVal) / prevVal;

  return {
    churnRate,
    mrrCents: snapshot.mrrCents,
    activeCustomers: snapshot.active,
    revenueLossCents: cur.revenueLossCents,
    atRiskCustomers: atRisk,
    newCustomers: created,
    deltas: {
      churnRate: prevChurnRate === null ? null : delta(churnRate, prevChurnRate),
      mrrCents: delta(snapshot.mrrCents, prevSnapshot.mrrCents),
      activeCustomers: delta(snapshot.active, prevSnapshot.active),
      revenueLossCents: delta(cur.revenueLossCents, prev.revenueLossCents),
      atRiskCustomers: null,
    },
  };
}

export async function getTimeseries(q: MetricsQuery): Promise<TimeseriesPoint[]> {
  const months = Math.min(24, Math.max(1, q.months));
  const plan = q.plan;

  // One aggregate query for month-end active customers, month-end MRR and
  // active-at-month-start (churn denominator).
  const seriesSql = `
    WITH months AS (
      SELECT generate_series(
        date_trunc('month', CURRENT_DATE) - ($1::int - 1) * INTERVAL '1 month',
        date_trunc('month', CURRENT_DATE),
        INTERVAL '1 month') AS m
    ),
    subs AS (
      SELECT s.customer_id, s.mrr_cents, s.started_at, s.ended_at
      FROM subscriptions s
      JOIN plans p ON p.id = s.plan_id
      WHERE ($2::text IS NULL OR p.name = $2)
    )
    SELECT to_char(m.m, 'YYYY-MM') AS month,
           COUNT(*) FILTER (
             WHERE s.started_at <= (m.m + INTERVAL '1 month')::date - 1
               AND (s.ended_at IS NULL OR s.ended_at >= (m.m + INTERVAL '1 month')::date - 1)
           )::int AS active_end,
           COALESCE(SUM(s.mrr_cents) FILTER (
             WHERE s.started_at <= (m.m + INTERVAL '1 month')::date - 1
               AND (s.ended_at IS NULL OR s.ended_at >= (m.m + INTERVAL '1 month')::date - 1)
           ), 0)::bigint AS mrr_end,
           COUNT(*) FILTER (
             WHERE s.started_at < m.m::date
               AND (s.ended_at IS NULL OR s.ended_at >= m.m::date)
           )::int AS active_start
    FROM months m
    LEFT JOIN subs s ON TRUE
    GROUP BY m.m
    ORDER BY m.m
  `;

  const churnSql = `
    SELECT to_char(c.churned_at, 'YYYY-MM') AS month,
           COUNT(*)::int AS churns,
           COALESCE(SUM(ls.mrr_cents), 0)::bigint AS loss
    FROM customers c
    LEFT JOIN LATERAL (
      SELECT s.mrr_cents, s.plan_id
      FROM subscriptions s
      WHERE s.customer_id = c.id
      ORDER BY s.started_at DESC, s.id DESC
      LIMIT 1
    ) ls ON TRUE
    JOIN plans p ON p.id = ls.plan_id
    WHERE c.status = 'churned'
      AND c.churned_at >= date_trunc('month', CURRENT_DATE) - ($1::int - 1) * INTERVAL '1 month'
      AND ($2::text IS NULL OR p.name = $2)
    GROUP BY 1
  `;

  const newSql = `
    SELECT to_char(created_at, 'YYYY-MM') AS month, COUNT(*)::int AS n
    FROM customers
    WHERE created_at >= date_trunc('month', CURRENT_DATE) - ($1::int - 1) * INTERVAL '1 month'
    GROUP BY 1
  `;

  const [seriesRes, churnRes, newRes] = await Promise.all([
    query<{ month: string; active_end: number; mrr_end: string; active_start: number }>(
      seriesSql,
      [months, plan ?? null],
    ),
    query<{ month: string; churns: number; loss: string }>(churnSql, [months, plan ?? null]),
    query<{ month: string; n: number }>(newSql, [months]),
  ]);

  const churnByMonth = new Map(churnRes.rows.map((r) => [r.month, r]));
  const newByMonth = new Map(newRes.rows.map((r) => [r.month, r.n]));

  return seriesRes.rows.map((r) => {
    const churn = churnByMonth.get(r.month);
    return {
      month: r.month,
      mrrCents: Number(r.mrr_end),
      activeCustomers: r.active_end,
      churnRate: r.active_start > 0 ? (churn?.churns ?? 0) / r.active_start : 0,
      revenueLossCents: Number(churn?.loss ?? 0),
      newCustomers: newByMonth.get(r.month) ?? 0,
    };
  });
}

export async function getPlanBreakdown(): Promise<PlanBreakdown[]> {
  const { rows } = await query<{ plan: string; customers: number; mrr: string }>(
    `WITH latest AS (
       SELECT DISTINCT ON (customer_id) customer_id, plan_id, mrr_cents
       FROM subscriptions
       ORDER BY customer_id, started_at DESC, id DESC
     )
     SELECT p.name AS plan, COUNT(*)::int AS customers, COALESCE(SUM(l.mrr_cents), 0)::bigint AS mrr
     FROM customers c
     JOIN latest l ON l.customer_id = c.id
     JOIN plans p ON p.id = l.plan_id
     WHERE c.status = 'active'
     GROUP BY p.name
     ORDER BY MIN(p.monthly_price_cents)`,
  );
  return rows.map((r) => ({
    plan: r.plan as PlanBreakdown["plan"],
    customers: r.customers,
    mrrCents: Number(r.mrr),
  }));
}