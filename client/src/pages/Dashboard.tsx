import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { PlanName } from "@churn/shared";
import { PLAN_NAMES } from "@churn/shared";
import { useCustomers, usePlanBreakdown, useSummary, useTimeseries } from "../api/hooks";
import { ChurnRateChart, MrrTrendChart, PlanDonut, RevenueLossChart } from "../components/Charts";
import {
  Avatar,
  Card,
  ChartSkeleton,
  DeltaBadge,
  EmptyState,
  ErrorState,
  KpiSkeleton,
  PlanPill,
  RiskBadge,
} from "../components/ui";
import { formatCents, formatCompactCents, formatNumber, formatPercent, relativeDays } from "../lib/format";

const PERIODS = [1, 3, 6, 12] as const;
const PIE_DOT_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#a855f7"];

export default function Dashboard() {
  const [params, setParams] = useSearchParams();
  const months = Math.min(12, Math.max(1, Number(params.get("months") ?? 6)));
  const planRaw = params.get("plan");
  const plan = PLAN_NAMES.includes(planRaw as PlanName) ? (planRaw as PlanName) : undefined;

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const summary = useSummary({ months, plan });
  const timeseries = useTimeseries({ months: 12, plan });
  const plansQ = usePlanBreakdown();
  const atRisk = useCustomers({
    page: 1,
    pageSize: 6,
    status: "active",
    plan,
    risk: "high",
    sort: "risk",
    order: "desc",
  });

  const periodLabel = useMemo(() => `trailing ${months} month${months > 1 ? "s" : ""}`, [months]);
  const s = summary.data;

  return (
    <>
      <div className="topbar">
        <div style={{ flex: 1 }}>
          <h1>Analytics dashboard</h1>
          <div className="subtitle">
            Live churn intelligence · {periodLabel}
            {plan ? ` · ${plan} plan` : " · all plans"}
          </div>
        </div>
        <div className="toolbar">
          <div className="seg" role="group" aria-label="Time range">
            {PERIODS.map((m) => (
              <button
                key={m}
                className={months === m ? "active" : ""}
                onClick={() => setParam("months", String(m))}
              >
                {m === 1 ? "1M" : `${m}M`}
              </button>
            ))}
          </div>
          <select
            className="select"
            value={plan ?? ""}
            onChange={(e) => setParam("plan", e.target.value || null)}
            aria-label="Plan filter"
          >
            <option value="">All plans</option>
            {PLAN_NAMES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="page">
        {summary.isError && <ErrorState message="Could not load dashboard metrics." onRetry={() => summary.refetch()} />}

        {/* KPI row */}
        <div className="kpi-grid">
          {!s ? (
            Array.from({ length: 5 }, (_, i) => <KpiSkeleton key={i} />)
          ) : (
            <>
              <div className="kpi" style={{ ["--kpi-accent" as string]: "#6366f1" }}>
                <div className="kpi-label">Monthly recurring revenue</div>
                <div className="kpi-value">{formatCompactCents(s.mrrCents)}</div>
                <div className="kpi-foot">
                  <DeltaBadge value={s.deltas.mrrCents} /> vs previous period
                </div>
              </div>
              <div className="kpi" style={{ ["--kpi-accent" as string]: "#10b981" }}>
                <div className="kpi-label">Active customers</div>
                <div className="kpi-value">{formatNumber(s.activeCustomers)}</div>
                <div className="kpi-foot">
                  <DeltaBadge value={s.deltas.activeCustomers} /> vs previous period
                </div>
              </div>
              <div className="kpi" style={{ ["--kpi-accent" as string]: "#f43f5e" }}>
                <div className="kpi-label">Churn rate</div>
                <div className="kpi-value">{formatPercent(s.churnRate)}</div>
                <div className="kpi-foot">
                  <DeltaBadge value={s.deltas.churnRate} goodWhenNegative /> {periodLabel}
                </div>
              </div>
              <div className="kpi" style={{ ["--kpi-accent" as string]: "#f59e0b" }}>
                <div className="kpi-label">Revenue lost to churn</div>
                <div className="kpi-value">{formatCompactCents(s.revenueLossCents)}</div>
                <div className="kpi-foot">
                  <DeltaBadge value={s.deltas.revenueLossCents} goodWhenNegative /> {periodLabel}
                </div>
              </div>
              <Link to={`/customers?status=active&risk=high&sort=risk&order=desc`} className="kpi" style={{ ["--kpi-accent" as string]: "#a855f7" }}>
                <div className="kpi-label">At-risk customers ↗</div>
                <div className="kpi-value">{formatNumber(s.atRiskCustomers)}</div>
                <div className="kpi-foot">High churn-risk scores right now</div>
              </Link>
            </>
          )}
        </div>

        {/* Trend + plan mix */}
        <div className="chart-grid-2">
          <Card title="MRR & active customers" subtitle="Month-end recurring revenue and active base, last 12 months">
            {!timeseries.data ? (
              <ChartSkeleton height={300} />
            ) : (
              <>
                <MrrTrendChart data={timeseries.data} />
                <div className="legend" style={{ marginTop: 6 }}>
                  <span><span className="dot" style={{ background: "#6366f1" }} />MRR</span>
                  <span><span className="dot" style={{ background: "#10b981" }} />Active customers</span>
                </div>
              </>
            )}
          </Card>
          <Card title="Plan mix" subtitle="Active customers by subscription plan">
            {!plansQ.data ? (
              <ChartSkeleton height={240} />
            ) : (
              <>
                <PlanDonut data={plansQ.data} />
                <div className="legend" style={{ marginTop: 4, flexDirection: "column", gap: 6 }}>
                  {plansQ.data.map((p, i) => (
                    <span key={p.plan} style={{ display: "flex", justifyContent: "space-between" }}>
                      <span><span className="dot" style={{ background: PIE_DOT_COLORS[i % 4] }} />{p.plan}</span>
                      <span className="num" style={{ color: "var(--ink-700)", fontWeight: 600 }}>
                        {formatNumber(p.customers)} · {formatCompactCents(p.mrrCents)}
                      </span>
                    </span>
                  ))}
                </div>
              </>
            )}
          </Card>
        </div>

        {/* Churn + revenue loss */}
        <div className="chart-grid-2">
          <Card title="Churn rate" subtitle="Monthly churn as a share of the active base">
            {!timeseries.data ? <ChartSkeleton height={240} /> : <ChurnRateChart data={timeseries.data} />}
          </Card>
          <Card title="Revenue lost" subtitle="MRR lost to cancellations each month">
            {!timeseries.data ? <ChartSkeleton height={240} /> : <RevenueLossChart data={timeseries.data} />}
          </Card>
        </div>

        {/* At-risk watchlist */}
        <Card
          title="Top at-risk accounts"
          subtitle="Active customers with the highest rule-based churn risk scores"
          actions={
            <Link className="btn btn-sm" to="/customers?status=active&risk=high&sort=risk&order=desc">
              View all →
            </Link>
          }
        >
          {atRisk.isError ? (
            <ErrorState message="Could not load at-risk accounts." onRetry={() => atRisk.refetch()} />
          ) : !atRisk.data ? (
            <div>
              {Array.from({ length: 4 }, (_, i) => <div className="skeleton row" key={i} />)}
            </div>
          ) : atRisk.data.items.length === 0 ? (
            <EmptyState
              icon="🎉"
              title="No high-risk accounts"
              message="Every active customer is currently scoring below the high-risk threshold. Nice retention work."
            />
          ) : (
            <div>
              {atRisk.data.items.map((c) => (
                <Link key={c.id} to={`/customers/${c.id}`} className="list-row">
                  <Avatar name={c.name} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cell-strong">{c.name}</div>
                    <div className="cell-sub">{c.company} · {c.industry}</div>
                  </div>
                  <PlanPill plan={c.plan} />
                  <span className="num cell-sub" style={{ width: 90, textAlign: "right" }}>{formatCents(c.mrrCents)}</span>
                  <span className="cell-sub" style={{ width: 90, textAlign: "right" }}>
                    active {relativeDays(c.daysSinceLastActive)}
                  </span>
                  <RiskBadge risk={c.risk} />
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
