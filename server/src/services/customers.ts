import type {
  CustomerDetail,
  CustomerQuery,
  CustomerSummary,
  Paginated,
  PlanName,
} from "@churn/shared";
import { assessRisk } from "./risk.js";
import { query } from "../db/pool.js";

/**
 * One SQL statement computes every risk signal for every customer using set
 * based aggregation (no N+1): latest subscription, activity windows, failed
 * payments and downgrades via a window function. The pure scoring engine then
 * turns signals into scores.
 */
const SIGNALS_SQL = `
WITH latest_sub AS (
  SELECT DISTINCT ON (customer_id) customer_id, plan_id, mrr_cents
  FROM subscriptions
  ORDER BY customer_id, started_at DESC, id DESC
),
act AS (
  SELECT customer_id,
         MAX(day) FILTER (WHERE logins > 0 OR events > 0) AS last_active,
         COALESCE(SUM(events) FILTER (WHERE day > CURRENT_DATE - 30), 0)  AS e30,
         COALESCE(SUM(events) FILTER (WHERE day > CURRENT_DATE - 60 AND day <= CURRENT_DATE - 31), 0) AS ep30,
         COALESCE(SUM(events) FILTER (WHERE day > CURRENT_DATE - 14), 0)  AS e14
  FROM activity
  GROUP BY customer_id
),
pay AS (
  SELECT customer_id, COUNT(*)::int AS failed90
  FROM payments
  WHERE status = 'failed' AND paid_at > CURRENT_DATE - 90
  GROUP BY customer_id
),
dg AS (
  SELECT customer_id, COUNT(*)::int AS downgrades90
  FROM (
    SELECT customer_id, mrr_cents, started_at,
           LAG(mrr_cents) OVER (PARTITION BY customer_id ORDER BY started_at, id) AS prev_mrr
    FROM subscriptions
  ) t
  WHERE prev_mrr IS NOT NULL AND mrr_cents < prev_mrr AND started_at > CURRENT_DATE - 90
  GROUP BY customer_id
)
SELECT c.id, c.name, c.email, c.company, c.industry, c.country, c.status,
       c.created_at, c.churned_at,
       p.name AS plan, ls.mrr_cents,
       act.last_active,
       act.e30, act.ep30, act.e14,
       COALESCE(pay.failed90, 0)    AS failed90,
       COALESCE(dg.downgrades90, 0) AS downgrades90
FROM customers c
JOIN latest_sub ls ON ls.customer_id = c.id
JOIN plans p ON p.id = ls.plan_id
LEFT JOIN act ON act.customer_id = c.id
LEFT JOIN pay ON pay.customer_id = c.id
LEFT JOIN dg ON dg.customer_id = c.id
`;

interface SignalRow {
  id: number;
  name: string;
  email: string;
  company: string;
  industry: string;
  country: string;
  status: "active" | "churned";
  created_at: Date;
  churned_at: Date | null;
  plan: PlanName;
  mrr_cents: number;
  last_active: string | null;
  e30: number;
  ep30: number;
  e14: number;
  failed90: number;
  downgrades90: number;
}

export interface ScoredCustomer extends CustomerSummary {
  riskScore: number;
}

export async function getScoredCustomers(): Promise<ScoredCustomer[]> {
  const { rows } = await query<SignalRow>(SIGNALS_SQL);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return rows.map((r) => {
    const daysSinceLastActive =
      r.last_active === null
        ? null
        : Math.round((today.getTime() - new Date(r.last_active + "T00:00:00Z").getTime()) / 86_400_000);

    const risk = assessRisk({
      status: r.status,
      daysSinceLastActive,
      failedPayments90: r.failed90,
      eventsLast30: r.e30,
      eventsPrev30: r.ep30,
      eventsLast14: r.e14,
      downgrades90: r.downgrades90,
    });

    return {
      id: r.id,
      name: r.name,
      email: r.email,
      company: r.company,
      industry: r.industry,
      country: r.country,
      status: r.status,
      plan: r.plan,
      mrrCents: r.mrr_cents,
      createdAt: (r.created_at as Date).toISOString(),
      churnedAt: r.churned_at ? (r.churned_at as Date).toISOString() : null,
      lastActiveDay: r.last_active,
      daysSinceLastActive,
      failedPayments: r.failed90,
      risk,
      riskScore: risk.score,
    };
  });
}

export async function listCustomers(
  q: CustomerQuery,
): Promise<Paginated<CustomerSummary>> {
  const all = await getScoredCustomers();

  let items = all;
  if (q.q) {
    const needle = q.q.toLowerCase();
    items = items.filter(
      (c) =>
        c.name.toLowerCase().includes(needle) ||
        c.email.toLowerCase().includes(needle) ||
        c.company.toLowerCase().includes(needle),
    );
  }
  if (q.status) items = items.filter((c) => c.status === q.status);
  if (q.plan) items = items.filter((c) => c.plan === q.plan);
  if (q.risk) items = items.filter((c) => c.risk.band === q.risk);

  const dir = q.order === "desc" ? -1 : 1;
  items = [...items].sort((a, b) => {
    switch (q.sort) {
      case "name":
        return dir * a.name.localeCompare(b.name);
      case "mrrCents":
        return dir * (a.mrrCents - b.mrrCents);
      case "createdAt":
        return dir * (Date.parse(a.createdAt) - Date.parse(b.createdAt));
      case "churnedAt":
        return dir * ((a.churnedAt ? Date.parse(a.churnedAt) : 0) - (b.churnedAt ? Date.parse(b.churnedAt) : 0));
      case "risk":
        return dir * (a.riskScore - b.riskScore) || a.name.localeCompare(b.name);
    }
  });

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(q.page, totalPages);
  const start = (page - 1) * q.pageSize;

  return {
    items: items.slice(start, start + q.pageSize).map(({ riskScore: _s, ...c }) => c),
    page,
    pageSize: q.pageSize,
    total,
    totalPages,
  };
}

export async function getCustomerDetail(id: number): Promise<CustomerDetail | null> {
  const base = await getScoredCustomers();
  const found = base.find((c) => c.id === id);
  if (!found) return null;

  const [subsRes, payRes, actRes, notesRes] = await Promise.all([
    query(
      `SELECT s.id, p.name AS plan, s.mrr_cents, s.started_at, s.ended_at,
              s.cancelled_at, s.reason
       FROM subscriptions s JOIN plans p ON p.id = s.plan_id
       WHERE s.customer_id = $1
       ORDER BY s.started_at DESC, s.id DESC`,
      [id],
    ),
    query(
      `SELECT id, amount_cents, status, paid_at, invoice_no
       FROM payments
       WHERE customer_id = $1
       ORDER BY paid_at DESC, id DESC
       LIMIT 12`,
      [id],
    ),
    query(
      `SELECT day, logins, events
       FROM activity
       WHERE customer_id = $1 AND day > CURRENT_DATE - 60
       ORDER BY day`,
      [id],
    ),
    query(
      `SELECT id, author, body, created_at
       FROM notes
       WHERE customer_id = $1
       ORDER BY created_at DESC`,
      [id],
    ),
  ]);

  const { riskScore: _s, ...summary } = found;

  return {
    ...summary,
    subscriptions: subsRes.rows.map((r) => ({
      id: r.id,
      plan: r.plan,
      mrrCents: r.mrr_cents,
      startedAt: fmtDate(r.started_at),
      endedAt: r.ended_at ? fmtDate(r.ended_at) : null,
      cancelledAt: r.cancelled_at ? new Date(r.cancelled_at).toISOString() : null,
      cancellationReason: r.reason,
    })),
    payments: payRes.rows.map((r) => ({
      id: r.id,
      amountCents: r.amount_cents,
      status: r.status,
      paidAt: fmtDate(r.paid_at),
      invoiceNo: r.invoice_no,
    })),
    activity: actRes.rows.map((r) => ({
      day: fmtDate(r.day),
      logins: r.logins,
      events: r.events,
    })),
    notes: notesRes.rows.map((r) => ({
      id: r.id,
      author: r.author,
      body: r.body,
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
}

function fmtDate(v: Date | string): string {
  return typeof v === "string" ? v : v.toISOString().slice(0, 10);
}

export async function addNote(
  customerId: number,
  author: string,
  body: string,
): Promise<{ id: number; author: string; body: string; createdAt: string } | null> {
  const exists = await query("SELECT 1 FROM customers WHERE id = $1", [customerId]);
  if (exists.rowCount === 0) return null;
  const { rows } = await query(
    `INSERT INTO notes (customer_id, author, body)
     VALUES ($1, $2, $3)
     RETURNING id, author, body, created_at`,
    [customerId, author, body],
  );
  const r = rows[0];
  return { id: r.id, author: r.author, body: r.body, createdAt: new Date(r.created_at).toISOString() };
}

export async function deleteNote(id: number): Promise<boolean> {
  const { rowCount } = await query("DELETE FROM notes WHERE id = $1", [id]);
  return (rowCount ?? 0) > 0;
}