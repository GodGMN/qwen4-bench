// ---------------------------------------------------------------------------
// Domain types shared between the API server and the web client.
// ---------------------------------------------------------------------------

export type CustomerStatus = "active" | "churned";
export type PlanName = "Starter" | "Growth" | "Scale" | "Enterprise";
export type RiskBand = "low" | "medium" | "high";
export type PaymentStatus = "succeeded" | "failed" | "refunded";

export interface Plan {
  id: number;
  name: PlanName;
  monthlyPriceCents: number;
}

export interface RiskBreakdownItem {
  /** Human-readable label, e.g. "No login for 18 days". */
  label: string;
  /** Points contributed by this rule. */
  points: number;
}

export interface RiskAssessment {
  score: number; // 0-100
  band: RiskBand;
  reasons: RiskBreakdownItem[];
}

export interface CustomerSummary {
  id: number;
  name: string;
  email: string;
  company: string;
  industry: string;
  country: string;
  status: CustomerStatus;
  plan: PlanName;
  mrrCents: number;
  createdAt: string;
  churnedAt: string | null;
  lastActiveDay: string | null; // YYYY-MM-DD
  daysSinceLastActive: number | null;
  failedPayments: number; // last 90 days
  risk: RiskAssessment;
}

export interface CustomerDetail extends CustomerSummary {
  subscriptions: SubscriptionRecord[];
  payments: PaymentRecord[];
  activity: ActivityDay[]; // last 60 days
  notes: NoteRecord[];
}

export interface SubscriptionRecord {
  id: number;
  plan: PlanName;
  mrrCents: number;
  startedAt: string; // YYYY-MM-DD
  endedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface PaymentRecord {
  id: number;
  amountCents: number;
  status: PaymentStatus;
  paidAt: string; // YYYY-MM-DD
  invoiceNo: string;
}

export interface ActivityDay {
  day: string; // YYYY-MM-DD
  logins: number;
  events: number;
}

export interface NoteRecord {
  id: number;
  author: string;
  body: string;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface MetricsSummary {
  churnRate: number; // 0-1, trailing period
  mrrCents: number; // current MRR
  activeCustomers: number;
  revenueLossCents: number; // MRR lost to churn in the period
  atRiskCustomers: number;
  newCustomers: number;
  /** Deltas vs the equivalent preceding period, ratio 0-1 (null if no baseline). */
  deltas: {
    churnRate: number | null;
    mrrCents: number | null;
    activeCustomers: number | null;
    revenueLossCents: number | null;
    atRiskCustomers: number | null;
  };
}

export interface TimeseriesPoint {
  month: string; // YYYY-MM
  mrrCents: number;
  activeCustomers: number;
  churnRate: number; // 0-1
  revenueLossCents: number;
  newCustomers: number;
}

export interface PlanBreakdown {
  plan: PlanName;
  customers: number;
  mrrCents: number;
}

export interface AtRiskCustomer extends CustomerSummary {}

// Query parameter shapes

export interface CustomerQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: CustomerStatus;
  plan?: PlanName;
  risk?: RiskBand;
  sort: "name" | "mrrCents" | "createdAt" | "churnedAt" | "risk";
  order: "asc" | "desc";
}

export interface MetricsQuery {
  /** Months of history for the trailing window (1-12). */
  months: number;
  plan?: PlanName;
}

export const PLAN_NAMES: PlanName[] = ["Starter", "Growth", "Scale", "Enterprise"];
export const STATUSES: CustomerStatus[] = ["active", "churned"];
export const RISK_BANDS: RiskBand[] = ["low", "medium", "high"];
export const SORT_FIELDS: CustomerQuery["sort"][] = ["name", "mrrCents", "createdAt", "churnedAt", "risk"];

export const PLAN_ORDER: Record<PlanName, number> = {
  Starter: 1,
  Growth: 2,
  Scale: 3,
  Enterprise: 4,
};

export const riskBandOf = (score: number): RiskBand =>
  score >= 45 ? "high" : score >= 20 ? "medium" : "low";

export const AT_RISK_SCORE_THRESHOLD = 45;