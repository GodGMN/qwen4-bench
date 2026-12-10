/* eslint-disable no-console */
import type { PoolClient } from "pg";
import pg from "pg";
import { config } from "../config.js";
import { pool } from "./pool.js";

// ---------------------------------------------------------------------------
// Deterministic RNG so seeding is reproducible.
// ---------------------------------------------------------------------------
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261210);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const chance = (p: number) => rand() < p;
const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
const intBetween = (lo: number, hi: number) => Math.floor(between(lo, hi + 1));

const DAY = 86_400_000;
const now = new Date();
const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const daysAgo = (n: number) => new Date(today.getTime() - n * DAY);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------
const PLANS = [
  { name: "Starter", price: 2900 },
  { name: "Growth", price: 7900 },
  { name: "Scale", price: 19900 },
  { name: "Enterprise", price: 49900 },
] as const;

const FIRST = ["Emma","Liam","Olivia","Noah","Ava","Ethan","Sophia","Mason","Isabella","Lucas","Mia","James","Charlotte","Benjamin","Amelia","Henry","Harper","Alexander","Evelyn","Daniel","Grace","David","Chloe","Joseph","Zoe","Samuel","Lily","Jack","Nova","Ryan","Alice","Leo","Ruby","Owen","Stella","Adam","Violet","Iris","Hazel"];
const LAST = ["Smith","Johnson","Brown","Garcia","Miller","Davis","Martinez","Lopez","Wilson","Anderson","Taylor","Thomas","Moore","Jackson","Martin","Lee","Perez","White","Harris","Sanchez","Clark","Ramirez","Lewis","Robinson","Walker","Young","Allen","King","Wright","Scott","Torres","Nguyen","Hill","Flores","Green","Adams","Nelson","Baker","Hall","Rivera"];
const ADJ = ["Swift","Bright","Quantum","North","Peak","Blue","Iron","Silver","Open","Prime","Nova","Vertex","Echo","Flux","Arc","Core","Zen","Hyper","Lunar","Solar"];
const NOUN = ["Labs","Works","Systems","Analytics","Digital","Health","Retail","Logistics","Fintech","Media","Cloud","Data","Motion","Grid","Path","Loop","Form","Field","Nest","Scale"];
const INDUSTRIES = ["Technology","Healthcare","Finance","Retail","Education","Manufacturing","Energy","Media","Logistics","Real Estate"];
const COUNTRIES = ["United States","United Kingdom","Germany","France","Canada","Australia","Netherlands","Sweden","Spain","Japan","Brazil","India"];
const CHURN_REASONS = ["No longer needed","Switched to a competitor","Too expensive","Missing key features","Poor support experience","Budget cuts","Found an alternative solution"];
const NOTE_BODIES = [
  "Kickoff call went well — team is excited about the analytics module.",
  "Asked about the API rate limits; shared the enterprise tier docs.",
  "Usage dropped sharply last month. Flagged for a success check-in.",
  "Payment failed twice; billing contact has been unresponsive.",
  "Requested a demo of the new reporting features for their ops team.",
  "Contract renewal conversation scheduled for next week.",
  "They downgraded after merging with another team — seat count shrank.",
  "Very active account; strong candidate for a case study.",
  "Support ticket about export limits — escalated to engineering.",
  "Champion left the company; need to identify a new stakeholder.",
  "Asked for quarterly business review templates.",
  "Considering adding seats for their new engineering pod.",
];
const NOTE_AUTHORS = ["Ana Torres", "Marcus Lee", "Priya Shah", "Tom Becker"];

type Archetype = "healthy" | "declining" | "payment-issues" | "downgrader";

interface SeedCustomer {
  name: string;
  email: string;
  company: string;
  industry: string;
  country: string;
  createdAt: Date;
  status: "active" | "churned";
  churnedAt: Date | null;
  archetype: Archetype;
  engagement: number;
  initialPlan: number;
  changes: { day: number; planIdx: number }[];
  churnDay: number | null;
  silentSinceDay: number | null;
  failureDays: number[];
  notes: string[];
}

// ---------------------------------------------------------------------------
// Customer generation
// ---------------------------------------------------------------------------
function buildCustomers(count: number): SeedCustomer[] {
  const customers: SeedCustomer[] = [];
  const usedEmails = new Set<string>();

  for (let i = 0; i < count; i++) {
    const first = pick(FIRST);
    const last = pick(LAST);
    const name = `${first} ${last}`;
    const company = `${pick(ADJ)} ${pick(NOUN)}`;
    const domain = company.toLowerCase().replace(/\s+/g, "");
    let email = `${first.toLowerCase()}.${last.toLowerCase()}@${domain}.com`;
    let n = 1;
    while (usedEmails.has(email)) {
      email = `${first.toLowerCase()}.${last.toLowerCase()}${n}@${domain}.com`;
      n++;
    }
    usedEmails.add(email);

    const churned = chance(0.2);
    // Churn dates spread evenly over the last 24 months.
    const churnDay = churned ? Math.floor(1 + rand() * 720) : null;

    let ageDays = intBetween(90, 780);
    if (churnDay !== null) {
      // A churned customer must exist 30+ days before churning.
      ageDays = Math.min(Math.max(ageDays, churnDay + 30), churnDay + 400);
    }
    const createdAt = daysAgo(ageDays);

    let archetype: Archetype = "healthy";
    if (!churned) {
      const r = rand();
      if (r < 0.18) archetype = "declining";
      else if (r < 0.30) archetype = "payment-issues";
      else if (r < 0.38) archetype = "downgrader";
    }

    const engagement =
      archetype === "healthy" ? between(6, 16)
      : archetype === "declining" ? between(4, 10)
      : between(3, 12);

    const initialPlan = chance(0.4) ? 0 : chance(0.5) ? 1 : chance(0.75) ? 2 : 3;

    // Plan changes over the lifetime (unique days).
    const changes: { day: number; planIdx: number }[] = [];
    const usedDays = new Set<number>();
    let planIdx = initialPlan;
    for (let d = ageDays - 30; d > (churnDay ?? 30) + 10; d -= 30) {
      if (usedDays.has(d)) continue;
      if (chance(planIdx < 3 ? 0.07 : 0.03)) {
        const up = planIdx < 3 && (archetype === "healthy" ? chance(0.8) : chance(0.4));
        const next = up ? planIdx + 1 : Math.max(0, planIdx - 1);
        if (next !== planIdx) {
          changes.push({ day: d, planIdx: next });
          usedDays.add(d);
          planIdx = next;
        }
      }
    }
    // Downgraders: guarantee a recent downgrade.
    if (archetype === "downgrader" && planIdx > 0 && chance(0.9)) {
      let d = intBetween(20, 80);
      while (usedDays.has(d)) d = intBetween(20, 80);
      changes.push({ day: d, planIdx: planIdx - 1 });
      usedDays.add(d);
    }

    // Payment failures (days ago).
    const failureDays: number[] = [];
    if (archetype === "payment-issues") {
      const fCount = intBetween(2, 4);
      for (let k = 0; k < fCount; k++) {
        let d = intBetween(5, 85);
        while (failureDays.includes(d)) d = intBetween(5, 85);
        failureDays.push(d);
      }
    } else if (chance(0.06)) {
      failureDays.push(intBetween(5, 120));
    }

    // Declining active customers go silent.
    const silentSinceDay =
      !churned && archetype === "declining"
        ? chance(0.6) ? intBetween(22, 50) : intBetween(8, 21)
        : null;

    const notes: string[] = [];
    if (chance(0.14)) {
      const nNotes = chance(0.3) ? 2 : 1;
      for (let k = 0; k < nNotes; k++) notes.push(pick(NOTE_BODIES));
    }

    customers.push({
      name, email, company,
      industry: pick(INDUSTRIES),
      country: pick(COUNTRIES),
      createdAt,
      status: churned ? "churned" : "active",
      churnedAt: churnDay !== null ? daysAgo(churnDay) : null,
      archetype, engagement, initialPlan, changes, churnDay, silentSinceDay, failureDays, notes,
    });
  }
  return customers;
}

// ---------------------------------------------------------------------------
// Insert helpers
// ---------------------------------------------------------------------------
async function insertReturningChunked(
  client: PoolClient,
  buildSql: (n: number) => string,
  rows: unknown[][],
  chunkSize: number,
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { rows: res } = await client.query(buildSql(chunk.length), chunk.flat());
    out.push(...res);
  }
  return out;
}

const placeholders = (rowWidth: number, count: number, offset = 0) =>
  Array.from({ length: count }, (_, i) =>
    `(${Array.from({ length: rowWidth }, (_, j) => `$${i * rowWidth + j + 1 + offset}`).join(",")})`,
  ).join(", ");

// ---------------------------------------------------------------------------
// Main seed
// ---------------------------------------------------------------------------
export async function seed(databaseUrl?: string): Promise<void> {
  const dedicated = databaseUrl ? new pg.Pool({ connectionString: databaseUrl, max: 1 }) : null;
  const client = dedicated ? await dedicated.connect() : await pool.connect();

  try {
    const { rows: countRows } = await client.query("SELECT COUNT(*)::int AS n FROM customers");
    if (countRows[0].n > 0) {
      console.log("Database already contains customers — skipping seed.");
      return;
    }

    console.log("Seeding database…");
    await client.query("BEGIN");
    await client.query(
      "TRUNCATE notes, payments, activity, subscriptions, customers, plans RESTART IDENTITY CASCADE",
    );

    // 1. Plans
    await client.query(
      `INSERT INTO plans (name, monthly_price_cents) VALUES ${placeholders(2, PLANS.length)}`,
      PLANS.flatMap((p) => [p.name, p.price]),
    );

    // 2. Customers
    const customers = buildCustomers(1200);
    const insertedCustomers = await insertReturningChunked(
      client,
      (n) => `INSERT INTO customers (name, email, company, industry, country, status, created_at, churned_at)
              VALUES ${placeholders(8, n)} RETURNING id, email`,
      customers.map((c) => [c.name, c.email, c.company, c.industry, c.country, c.status, c.createdAt, c.churnedAt]),
      200,
    );
    const idByEmail = new Map(insertedCustomers.map((r) => [r.email as string, r.id as number]));
    const withIds = customers.map((c) => ({ id: idByEmail.get(c.email)!, c }));

    // 3. Subscriptions — build one non-overlapping segment per plan period.
    interface SubRow { customerId: number; planIdx: number; mrr: number; startedAt: Date; endedAt: Date | null; cancelledAt: Date | null; reason: string | null }
    const subRows: SubRow[] = [];
    for (const { id: customerId, c } of withIds) {
      let curStart = c.createdAt;
      let curPlan = c.initialPlan;
      const events = [...c.changes].sort((a, b) => b.day - a.day); // newest change first
      for (const ch of events) {
        if (c.churnDay !== null && ch.day <= c.churnDay) break;
        subRows.push({
          customerId, planIdx: curPlan, mrr: PLANS[curPlan].price,
          startedAt: curStart, endedAt: daysAgo(ch.day - 1), cancelledAt: null, reason: null,
        });
        curStart = daysAgo(ch.day);
        curPlan = ch.planIdx;
      }
      if (c.churnDay !== null) {
        subRows.push({
          customerId, planIdx: curPlan, mrr: PLANS[curPlan].price,
          startedAt: curStart, endedAt: c.churnedAt, cancelledAt: c.churnedAt, reason: pick(CHURN_REASONS),
        });
      } else {
        subRows.push({
          customerId, planIdx: curPlan, mrr: PLANS[curPlan].price,
          startedAt: curStart, endedAt: null, cancelledAt: null, reason: null,
        });
      }
    }
    const insertedSubs = await insertReturningChunked(
      client,
      (n) => `INSERT INTO subscriptions (customer_id, plan_id, mrr_cents, started_at, ended_at, cancelled_at, reason)
              VALUES ${placeholders(7, n)} RETURNING id`,
      subRows.map((s) => [s.customerId, s.planIdx + 1, s.mrr, isoDate(s.startedAt), s.endedAt ? isoDate(s.endedAt) : null, s.cancelledAt, s.reason]),
      200,
    );
    const subs = insertedSubs.map((r, i) => ({ row: subRows[i], id: r.id as number }));

    // 4. Payments — monthly billing anchored on the subscription start date,
    //    covering the trailing ~13 months, plus scripted failure events.
    interface PayRow { customerId: number; subId: number | null; amount: number; status: "succeeded" | "failed" | "refunded"; day: number; invoice: string }
    const payRows: PayRow[] = [];
    let invoiceSeq = 1000;
    const byId = new Map(withIds.map((x) => [x.id, x.c]));

    for (const { row: s, id: subId } of subs) {
      const endDate = s.endedAt ?? today;
      const cutoff = daysAgo(390);
      for (let k = 0; k < 24; k++) {
        const payDate = new Date(s.startedAt);
        payDate.setUTCMonth(payDate.getUTCMonth() + k);
        if (payDate > endDate) break;
        if (payDate < cutoff) continue;
        const roll = rand();
        const status: PayRow["status"] = roll < 0.015 ? "refunded" : roll < 0.028 ? "failed" : "succeeded";
        payRows.push({
          customerId: s.customerId, subId, amount: s.mrr, status,
          day: Math.round((today.getTime() - payDate.getTime()) / DAY),
          invoice: `INV-${2000 + invoiceSeq++}`,
        });
      }
    }
    // Scripted failures on exact days (drives the risk engine).
    for (const { id: customerId, c } of withIds) {
      for (const day of c.failureDays) {
        const active = subs.find(
          (x) => x.row.customerId === customerId &&
                 isoDate(x.row.startedAt) <= isoDate(daysAgo(day)) &&
                 (x.row.endedAt === null || isoDate(x.row.endedAt) >= isoDate(daysAgo(day))),
        );
        if (!active) continue;
        payRows.push({
          customerId, subId: active.id, amount: active.row.mrr, status: "failed", day,
          invoice: `INV-${2000 + invoiceSeq++}`,
        });
      }
    }
    await insertReturningChunked(
      client,
      (n) => `INSERT INTO payments (customer_id, subscription_id, amount_cents, status, paid_at, invoice_no)
              VALUES ${placeholders(6, n)}`,
      payRows.map((p) => [p.customerId, p.subId, p.amount, p.status, isoDate(daysAgo(p.day)), p.invoice]),
      500,
    );

    // 5. Activity — daily logins/events for the trailing 12 months.
    const activityRows: [number, string, number, number][] = [];
    for (const { id: customerId, c } of withIds) {
      const ageDays = Math.round((today.getTime() - c.createdAt.getTime()) / DAY);
      const startDay = Math.min(365, ageDays);
      for (let d = startDay; d >= 1; d--) {
        // d counts days ago; activity stops at the churn / silence boundary.
        if (c.churnDay !== null && d < c.churnDay) continue;
        if (c.silentSinceDay !== null && d < c.silentSinceDay) continue;

        let multiplier = 1;
        if (c.archetype === "declining") multiplier = Math.max(0.05, Math.min(1, d / 60));

        const weekday = daysAgo(d).getUTCDay();
        const weekendFactor = weekday === 0 || weekday === 6 ? 0.25 : 1;
        if (chance(0.12 / Math.max(0.3, multiplier) * (1 / weekendFactor) * 0.5)) continue;

        const base = c.engagement * weekendFactor * multiplier;
        const events = Math.max(0, Math.round(base * between(0.4, 1.6)));
        const logins = events === 0 ? 0 : Math.max(1, Math.round(events * between(0.3, 0.9)));
        activityRows.push([customerId, isoDate(daysAgo(d)), logins, events]);
      }
    }
    await insertReturningChunked(
      client,
      (n) => `INSERT INTO activity (customer_id, day, logins, events) VALUES ${placeholders(4, n)}`,
      activityRows,
      4000,
    );

    // 6. Notes
    const noteRows: [number, string, string, Date][] = [];
    for (const { id: customerId, c } of withIds) {
      c.notes.forEach((body, k) => {
        noteRows.push([customerId, pick(NOTE_AUTHORS), body, daysAgo(intBetween(2, 200) + k * 30)]);
      });
    }
    if (noteRows.length > 0) {
      await insertReturningChunked(
        client,
        (n) => `INSERT INTO notes (customer_id, author, body, created_at) VALUES ${placeholders(4, n)}`,
        noteRows,
        200,
      );
    }

    await client.query("COMMIT");

    const { rows: stats } = await client.query(
      `SELECT (SELECT COUNT(*) FROM customers) AS customers,
              (SELECT COUNT(*) FROM customers WHERE status='churned') AS churned,
              (SELECT COUNT(*) FROM subscriptions) AS subscriptions,
              (SELECT COUNT(*) FROM payments) AS payments,
              (SELECT COUNT(*) FROM activity) AS activity,
              (SELECT COUNT(*) FROM notes) AS notes`,
    );
    console.log(
      `Seeded: ${stats[0].customers} customers (${stats[0].churned} churned), ` +
      `${stats[0].subscriptions} subscriptions, ${stats[0].payments} payments, ` +
      `${stats[0].activity} activity rows, ${stats[0].notes} notes.`,
    );
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
    if (dedicated) await dedicated.end();
  }
}

const isMain = process.argv[1] !== undefined && /seed\.(ts|js)$/.test(process.argv[1]);
if (isMain) {
  seed(process.env.DATABASE_URL ?? config.databaseUrl)
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}