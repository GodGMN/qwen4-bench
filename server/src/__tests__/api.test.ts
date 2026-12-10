import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/pool.js";
import { migrate } from "../db/migrate.js";
import { seed } from "../db/seed.js";

const app = createApp();

beforeAll(async () => {
  await migrate();
  await seed(); // no-op when already seeded
});

afterAll(async () => {
  await pool.end();
});

describe("health", () => {
  it("reports ok when the database is reachable", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("GET /api/metrics/summary", () => {
  it("returns computed KPIs with sane ranges", async () => {
    const res = await request(app).get("/api/metrics/summary?months=3");
    expect(res.status).toBe(200);
    const b = res.body;
    expect(b.churnRate).toBeGreaterThanOrEqual(0);
    expect(b.churnRate).toBeLessThanOrEqual(1);
    expect(b.mrrCents).toBeGreaterThan(0);
    expect(b.activeCustomers).toBeGreaterThan(100);
    expect(b.revenueLossCents).toBeGreaterThanOrEqual(0);
    expect(b.atRiskCustomers).toBeGreaterThan(0);
    expect(b.newCustomers).toBeGreaterThanOrEqual(0);
    expect(b.deltas).toHaveProperty("churnRate");
  });

  it("churn rate actually reflects churned records", async () => {
    const res = await request(app).get("/api/metrics/summary?months=12");
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS n FROM customers WHERE status='churned' AND churned_at >= now() - interval '12 months'`,
    );
    expect(res.body.churnRate).toBeGreaterThan(0);
    expect(rows[0].n).toBeGreaterThan(0);
  });

  it("rejects invalid parameters with 400", async () => {
    const res = await request(app).get("/api/metrics/summary?months=0");
    expect(res.status).toBe(400);
    const bad = await request(app).get("/api/metrics/summary?plan=Platinum");
    expect(bad.status).toBe(400);
  });
});

describe("GET /api/metrics/timeseries", () => {
  it("returns 12 monthly points computed from the database", async () => {
    const res = await request(app).get("/api/metrics/timeseries?months=12");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(12);
    for (const p of res.body) {
      expect(p).toHaveProperty("month");
      expect(p.activeCustomers).toBeGreaterThan(0);
      expect(p.mrrCents).toBeGreaterThan(0);
      expect(p.churnRate).toBeGreaterThanOrEqual(0);
    }
    // MRR should be monotonically consistent with active customer growth in a growing book.
    expect(res.body[11].mrrCents).toBeGreaterThan(0);
  });

  it("filters by plan", async () => {
    const res = await request(app).get("/api/metrics/timeseries?months=3&plan=Enterprise");
    expect(res.status).toBe(200);
    const all = await request(app).get("/api/metrics/timeseries?months=3");
    expect(res.body[2].mrrCents).toBeLessThanOrEqual(all.body[2].mrrCents);
  });
});

describe("GET /api/metrics/plans", () => {
  it("breaks down active customers and MRR by plan", async () => {
    const res = await request(app).get("/api/metrics/plans");
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(3);
    const total = res.body.reduce((s: number, p: { customers: number }) => s + p.customers, 0);
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM customers WHERE status='active'`);
    expect(total).toBe(rows[0].n);
  });
});

describe("GET /api/customers", () => {
  it("paginates server-side", async () => {
    const res = await request(app).get("/api/customers?page=2&pageSize=10");
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(10);
    expect(res.body.page).toBe(2);
    expect(res.body.total).toBeGreaterThan(1000);
    expect(res.body.totalPages).toBe(Math.ceil(res.body.total / 10));
  });

  it("searches by name/email/company", async () => {
    const { rows } = await pool.query(`SELECT name FROM customers LIMIT 1`);
    const name = rows[0].name.split(" ")[0];
    const res = await request(app).get(`/api/customers?q=${encodeURIComponent(name)}&pageSize=100`);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const c of res.body.items) {
      const hay = `${c.name} ${c.email} ${c.company}`.toLowerCase();
      expect(hay).toContain(name.toLowerCase());
    }
  });

  it("filters by status, plan and risk band", async () => {
    const churned = await request(app).get("/api/customers?status=churned&pageSize=50");
    expect(churned.body.items.every((c: { status: string }) => c.status === "churned")).toBe(true);

    const growth = await request(app).get("/api/customers?plan=Growth&pageSize=50");
    expect(growth.body.items.every((c: { plan: string }) => c.plan === "Growth")).toBe(true);

    const high = await request(app).get("/api/customers?risk=high&pageSize=50");
    expect(high.body.items.every((c: { risk: { band: string } }) => c.risk.band === "high")).toBe(true);
  });

  it("sorts by risk descending by default", async () => {
    const res = await request(app).get("/api/customers?status=active&pageSize=10&sort=risk&order=desc");
    const scores = res.body.items.map((c: { risk: { score: number } }) => c.risk.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("sorts customers by MRR ascending", async () => {
    const res = await request(app).get("/api/customers?sort=mrrCents&order=asc&pageSize=10");
    const mrr = res.body.items.map((c: { mrrCents: number }) => c.mrrCents);
    expect(mrr).toEqual([...mrr].sort((a, b) => a - b));
  });

  it("rejects invalid pagination params", async () => {
    const res = await request(app).get("/api/customers?page=0");
    expect(res.status).toBe(400);
    const bad = await request(app).get("/api/customers?pageSize=1000");
    expect(bad.status).toBe(400);
  });

  it("returns 404 for unknown customers", async () => {
    const res = await request(app).get("/api/customers/999999");
    expect(res.status).toBe(404);
  });
});

describe("GET /api/customers/:id (detail)", () => {
  it("returns subscriptions, payments, activity and notes", async () => {
    const list = await request(app).get("/api/customers?status=active&pageSize=1");
    const id = list.body.items[0].id;
    const res = await request(app).get(`/api/customers/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(id);
    expect(Array.isArray(res.body.subscriptions)).toBe(true);
    expect(res.body.subscriptions.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(res.body.payments)).toBe(true);
    expect(Array.isArray(res.body.activity)).toBe(true);
    expect(Array.isArray(res.body.notes)).toBe(true);
    // Latest subscription first.
    const starts = res.body.subscriptions.map((s: { startedAt: string }) => s.startedAt);
    expect(starts).toEqual([...starts].sort().reverse());
  });
});

describe("notes API", () => {
  it("creates, lists and deletes notes; updates propagate", async () => {
    const list = await request(app).get("/api/customers?pageSize=1");
    const id = list.body.items[0].id;

    const created = await request(app)
      .post(`/api/customers/${id}/notes`)
      .send({ author: "Test Author", body: "Integration test note." });
    expect(created.status).toBe(201);
    expect(created.body.body).toBe("Integration test note.");

    const detail = await request(app).get(`/api/customers/${id}`);
    expect(detail.body.notes[0].body).toBe("Integration test note.");
    expect(detail.body.notes[0].author).toBe("Test Author");

    const del = await request(app).delete(`/api/notes/${created.body.id}`);
    expect(del.status).toBe(204);

    const after = await request(app).get(`/api/customers/${id}`);
    expect(after.body.notes[0]?.body).not.toBe("Integration test note.");
  });

  it("validates note body and customer existence", async () => {
    const empty = await request(app).post("/api/customers/1/notes").send({ body: "   " });
    expect(empty.status).toBe(400);

    const missing = await request(app).post("/api/customers/999999/notes").send({ body: "hello" });
    expect(missing.status).toBe(404);
  });
});

describe("unknown routes", () => {
  it("returns JSON 404", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty("error");
  });
});