import type { RiskAssessment, RiskBreakdownItem, RiskBand } from "@churn/shared";
import { riskBandOf } from "@churn/shared";

/**
 * Raw per-customer signals, aggregated in SQL (see services/customers.ts).
 * The scoring itself is a pure function so it can be unit-tested in isolation.
 */
export interface RiskSignals {
  status: "active" | "churned";
  /** Days since the customer last performed any activity; null = never active. */
  daysSinceLastActive: number | null;
  /** Failed payments in the trailing 90 days. */
  failedPayments90: number;
  /** Product events in the last 30 days. */
  eventsLast30: number;
  /** Product events in the previous 30 days (31–60 days ago). */
  eventsPrev30: number;
  /** Product events in the last 14 days. */
  eventsLast14: number;
  /** Subscription plan downgrades started in the last 90 days. */
  downgrades90: number;
}

export interface RiskRule {
  /** Returns points contributed (and a reason) when the rule fires. */
  evaluate: (s: RiskSignals) => RiskBreakdownItem | null;
}

/**
 * Rule-based churn risk scoring. Each rule contributes points; the total is
 * clamped to 0–100 and mapped to low / medium / high bands.
 *
 * Thresholds and weights live in one place so they are easy to tune and to
 * cover with tests.
 */
export const RISK_RULES: RiskRule[] = [
  {
    // Inactivity is the strongest churn signal.
    evaluate: (s) => {
      const d = s.daysSinceLastActive;
      if (d === null) return { label: "No recorded activity", points: 25 };
      if (d >= 21) return { label: `No activity for ${d} days`, points: 30 };
      if (d >= 14) return { label: `No activity for ${d} days`, points: 18 };
      if (d >= 7) return { label: `No activity for ${d} days`, points: 8 };
      return null;
    },
  },
  {
    // Payment failures directly precede involuntary churn.
    evaluate: (s) => {
      if (s.failedPayments90 >= 3)
        return { label: `${s.failedPayments90} failed payments in 90 days`, points: 28 };
      if (s.failedPayments90 === 2)
        return { label: "2 failed payments in 90 days", points: 20 };
      if (s.failedPayments90 === 1)
        return { label: "Failed payment in the last 90 days", points: 12 };
      return null;
    },
  },
  {
    // Sharply declining usage relative to the previous month.
    evaluate: (s) => {
      if (s.eventsPrev30 >= 20 && s.eventsLast30 <= s.eventsPrev30 * 0.5)
        return { label: "Usage down more than 50% vs previous month", points: 20 };
      if (s.eventsPrev30 >= 20 && s.eventsLast30 <= s.eventsPrev30 * 0.75)
        return { label: "Usage declining vs previous month", points: 10 };
      return null;
    },
  },
  {
    // Two weeks of complete silence for an account with history.
    evaluate: (s) =>
      s.eventsLast14 === 0 && s.eventsPrev30 > 0
        ? { label: "No activity in the last 14 days", points: 12 }
        : null,
  },
  {
    // Downgrades signal shrinking commitment.
    evaluate: (s) =>
      s.downgrades90 > 0
        ? {
            label: `${s.downgrades90} subscription downgrade${s.downgrades90 > 1 ? "s" : ""} in 90 days`,
            points: Math.min(30, 15 * s.downgrades90),
          }
        : null,
  },
];

export function assessRisk(signals: RiskSignals): RiskAssessment {
  if (signals.status === "churned") {
    return { score: 0, band: "low", reasons: [] };
  }

  const reasons: RiskBreakdownItem[] = [];
  let score = 0;
  for (const rule of RISK_RULES) {
    const item = rule.evaluate(signals);
    if (item) {
      reasons.push(item);
      score += item.points;
    }
  }

  score = Math.min(100, score);
  return { score, band: bandOf(score), reasons };
}

function bandOf(score: number): RiskBand {
  return riskBandOf(score);
}