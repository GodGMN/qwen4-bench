import type { ReactNode } from "react";
import type { PlanName, RiskAssessment } from "@churn/shared";
import { initials } from "../lib/format";

const AVATAR_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#a855f7", "#14b8a6", "#f97316"];

export function Avatar({ name, size }: { name: string; size?: number }) {
  const color = AVATAR_COLORS[(name.charCodeAt(0) + name.length) % AVATAR_COLORS.length];
  return (
    <span
      className="avatar"
      style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)`, ...(size ? { width: size, height: size, fontSize: size / 3.2 } : {}) }}
    >
      {initials(name)}
    </span>
  );
}

export function StatusPill({ status }: { status: "active" | "churned" }) {
  return (
    <span className={`pill ${status}`}>
      <span className="dot" />
      {status === "active" ? "Active" : "Churned"}
    </span>
  );
}

export function PlanPill({ plan }: { plan: PlanName }) {
  return <span className={`pill plan-${plan}`}>{plan}</span>;
}

export function RiskBadge({ risk, showMeter = true }: { risk: RiskAssessment; showMeter?: boolean }) {
  if (risk.band === "low" && risk.score === 0) {
    return <span className="risk-pill low">Healthy</span>;
  }
  return (
    <span className={`risk-pill ${risk.band}`} title={risk.reasons.map((r) => `${r.label} (+${r.points})`).join("\n")}>
      {showMeter && (
        <span className="risk-meter">
          <i style={{ width: `${Math.min(100, risk.score)}%` }} />
        </span>
      )}
      {risk.band === "high" ? "High risk" : risk.band === "medium" ? "Medium" : "Low"} · {risk.score}
    </span>
  );
}

export function DeltaBadge({ value, goodWhenNegative = false }: { value: number | null; goodWhenNegative?: boolean }) {
  if (value === null || !Number.isFinite(value)) return <span className="delta neutral">—</span>;
  const pct = Math.abs(value * 100).toFixed(1);
  const up = value >= 0;
  const good = goodWhenNegative ? !up : up;
  const cls = value === 0 ? "neutral" : good ? "good" : "bad";
  return (
    <span className={`delta ${cls}`}>
      {up ? "▲" : "▼"} {pct}%
    </span>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-header">
          <div>
            {title && <div className="card-title">{title}</div>}
            {subtitle && <div className="card-subtitle">{subtitle}</div>}
          </div>
          {actions}
        </div>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function EmptyState({ icon = "🗂️", title, message, action }: { icon?: string; title: string; message: string; action?: ReactNode }) {
  return (
    <div className="state-box">
      <div className="icon">{icon}</div>
      <h3>{title}</h3>
      <p>{message}</p>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box">
      <span>⚠️ {message}</span>
      {onRetry && (
        <button className="btn btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function KpiSkeleton() {
  return (
    <div className="card">
      <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="skeleton" style={{ width: "55%" }} />
        <div className="skeleton" style={{ width: "40%", height: 26 }} />
        <div className="skeleton" style={{ width: "70%" }} />
      </div>
    </div>
  );
}

export function ChartSkeleton({ height = 280 }: { height?: number }) {
  return <div className="skeleton chart" style={{ height }} />;
}