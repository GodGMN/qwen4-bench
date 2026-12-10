import { describe, it, expect } from "vitest";
import { assessRisk } from "../services/risk.js";

const base = {
  status: "active" as const,
  daysSinceLastActive: 1,
  failedPayments90: 0,
  eventsLast30: 100,
  eventsPrev30: 100,
  eventsLast14: 40,
  downgrades90: 0,
};

describe("churn risk engine", () => {
  it("scores a healthy customer as low risk", () => {
    const r = assessRisk(base);
    expect(r.score).toBe(0);
    expect(r.band).toBe("low");
    expect(r.reasons).toHaveLength(0);
  });

  it("flags long inactivity heavily", () => {
    const r = assessRisk({ ...base, daysSinceLastActive: 25, eventsLast14: 0, eventsPrev30: 50, eventsLast30: 5 });
    expect(r.band).toBe("high");
    expect(r.reasons.some((x) => x.label.includes("No activity"))).toBe(true);
  });

  it("treats never-active customers as risky", () => {
    const r = assessRisk({ ...base, daysSinceLastActive: null, eventsLast14: 0, eventsPrev30: 0 });
    expect(r.score).toBeGreaterThanOrEqual(25);
    expect(r.reasons[0].label).toBe("No recorded activity");
  });

  it("escalates with failed payment count", () => {
    const one = assessRisk({ ...base, failedPayments90: 1 });
    const two = assessRisk({ ...base, failedPayments90: 2 });
    const three = assessRisk({ ...base, failedPayments90: 3 });
    expect(one.score).toBe(12);
    expect(two.score).toBe(20);
    expect(three.score).toBe(28);
  });

  it("detects >50% usage decline", () => {
    const r = assessRisk({ ...base, eventsLast30: 40, eventsPrev30: 100, eventsLast14: 20 });
    expect(r.reasons.some((x) => x.label.includes("down more than 50%"))).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(20);
  });

  it("detects milder usage decline (<=50%)", () => {
    const r = assessRisk({ ...base, eventsLast30: 70, eventsPrev30: 100, eventsLast14: 30 });
    expect(r.reasons.some((x) => x.label === "Usage declining vs previous month")).toBe(true);
  });

  it("does not penalize decline without a meaningful baseline", () => {
    const r = assessRisk({ ...base, eventsLast30: 5, eventsPrev30: 10 });
    expect(r.reasons.some((x) => x.label.includes("Usage"))).toBe(false);
  });

  it("flags 14 days of silence for accounts with history", () => {
    const r = assessRisk({ ...base, eventsLast14: 0, eventsPrev30: 40, eventsLast30: 40, daysSinceLastActive: 15 });
    expect(r.reasons.some((x) => x.label === "No activity in the last 14 days")).toBe(true);
  });

  it("counts downgrades and caps their contribution", () => {
    const r1 = assessRisk({ ...base, downgrades90: 1 });
    expect(r1.score).toBe(15);
    const r5 = assessRisk({ ...base, downgrades90: 5 });
    expect(r5.reasons[0].points).toBe(30); // capped
  });

  it("combines multiple signals into a high-risk score, capped at 100", () => {
    const r = assessRisk({
      status: "active",
      daysSinceLastActive: 30,
      failedPayments90: 4,
      eventsLast30: 10,
      eventsPrev30: 100,
      eventsLast14: 0,
      downgrades90: 2,
    });
    expect(r.score).toBe(100);
    expect(r.band).toBe("high");
    expect(r.reasons.length).toBeGreaterThanOrEqual(4);
  });

  it("returns zero risk for churned customers", () => {
    const r = assessRisk({ ...base, status: "churned", daysSinceLastActive: 200 });
    expect(r.score).toBe(0);
    expect(r.band).toBe("low");
  });

  it("maps scores to the right bands", () => {
    expect(assessRisk({ ...base, daysSinceLastActive: 15 }).band).toBe("low"); // 18 pts
    expect(assessRisk({ ...base, failedPayments90: 2 }).band).toBe("medium"); // 20 pts
    expect(assessRisk({ ...base, failedPayments90: 3, daysSinceLastActive: 25, eventsLast14: 0, eventsPrev30: 40, eventsLast30: 5 }).band).toBe("high");
  });
});