import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ComposedChart,
} from "recharts";
import type { PlanBreakdown, TimeseriesPoint } from "@churn/shared";
import { formatCompactCents, formatCents, formatMonth, formatNumber, formatPercent } from "../lib/format";

const GRID = "#edf0f6";
const AXIS = { fontSize: 11, fill: "#9aa3ba" };

function TipBox({ title, rows }: { title: string; rows: [string, string, string][] }) {
  return (
    <div style={{
      background: "#0b1220", color: "#fff", borderRadius: 10, padding: "9px 12px",
      fontSize: 12, boxShadow: "0 8px 24px rgba(11,18,32,0.35)", minWidth: 150,
    }}>
      <div style={{ fontWeight: 700, marginBottom: 5 }}>{title}</div>
      {rows.map(([label, value, color]) => (
        <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "1.5px 0" }}>
          <span style={{ color: "#9aa3ba" }}>
            <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: color, marginRight: 6 }} />
            {label}
          </span>
          <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{value}</span>
        </div>
      ))}
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function chartTooltip(content: any) {
  const { active, payload, label } = content;
  if (!active || !payload?.length) return null;
  const rows: [string, string, string][] = payload.map((p: any) => {
    let value: string;
    if (p.dataKey === "churnRate") value = formatPercent(p.value);
    else if (p.dataKey === "mrrCents" || p.dataKey === "revenueLossCents" || p.dataKey === "mrr") value = formatCents(p.value);
    else value = formatNumber(p.value);
    return [p.name, value, p.color ?? p.stroke ?? "#6366f1"];
  });
  return <TipBox title={label} rows={rows} />;
}

export function MrrTrendChart({ data }: { data: TimeseriesPoint[] }) {
  const rows = data.map((d) => ({ ...d, month: formatMonth(d.month) }));
  return (
    <div className="chart-wrap" style={{ height: 300 }}>
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="mrrFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis yAxisId="l" tick={AXIS} axisLine={false} tickLine={false} width={54}
                 tickFormatter={(v: number) => formatCompactCents(v)} />
          <YAxis yAxisId="r" orientation="right" tick={AXIS} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={chartTooltip} cursor={{ stroke: "#c7d0e0", strokeDasharray: 4 }} />
          <Area yAxisId="l" type="monotone" dataKey="mrrCents" name="MRR" stroke="#6366f1" strokeWidth={2.5}
                fill="url(#mrrFill)" animationDuration={500} />
          <Line yAxisId="r" type="monotone" dataKey="activeCustomers" name="Active customers"
                stroke="#10b981" strokeWidth={2} dot={false} animationDuration={500} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChurnRateChart({ data }: { data: TimeseriesPoint[] }) {
  const rows = data.map((d) => ({ ...d, month: formatMonth(d.month), churnRate: +(d.churnRate * 100).toFixed(2) }));
  return (
    <div className="chart-wrap" style={{ height: 240 }}>
      <ResponsiveContainer>
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="churnFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis tick={AXIS} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => `${v}%`} />
          <Tooltip content={chartTooltip} cursor={{ stroke: "#c7d0e0", strokeDasharray: 4 }} />
          <Area type="monotone" dataKey="churnRate" name="Churn rate" stroke="#f43f5e" strokeWidth={2.5}
                fill="url(#churnFill)" animationDuration={500} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RevenueLossChart({ data }: { data: TimeseriesPoint[] }) {
  const rows = data.map((d) => ({ ...d, month: formatMonth(d.month) }));
  return (
    <div className="chart-wrap" style={{ height: 240 }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis tick={AXIS} axisLine={false} tickLine={false} width={54}
                 tickFormatter={(v: number) => formatCompactCents(v)} />
          <Tooltip content={chartTooltip} cursor={{ fill: "rgba(99,102,241,0.06)" }} />
          <Bar dataKey="revenueLossCents" name="Revenue lost" fill="#f59e0b" radius={[6, 6, 0, 0]}
               animationDuration={500} maxBarSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const PIE_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#a855f7"];

export function PlanDonut({ data }: { data: PlanBreakdown[] }) {
  const rows = data.map((d) => ({ name: d.plan, customers: d.customers, mrr: d.mrrCents }));
  return (
    <div className="chart-wrap" style={{ height: 240 }}>
      <ResponsiveContainer>
        <PieChart>
          <Pie data={rows} dataKey="customers" nameKey="name" innerRadius={62} outerRadius={88}
               paddingAngle={3} strokeWidth={2} stroke="#fff" animationDuration={500}>
            {rows.map((_, i) => (
              <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip content={chartTooltip} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ActivityChart({ data }: { data: { day: string; logins: number; events: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: formatMonth(d.day.slice(0, 7)) + " " + d.day.slice(8) }));
  return (
    <div className="chart-wrap" style={{ height: 220 }}>
      <ResponsiveContainer>
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="eventsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="loginsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a855f7" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#a855f7" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={{ ...AXIS, fontSize: 10 }} axisLine={false} tickLine={false}
                 interval="preserveStartEnd" minTickGap={28} />
          <YAxis tick={AXIS} axisLine={false} tickLine={false} width={36} />
          <Tooltip content={chartTooltip} cursor={{ stroke: "#c7d0e0", strokeDasharray: 4 }} />
          <Area type="monotone" dataKey="events" name="Product events" stroke="#0ea5e9" strokeWidth={2}
                fill="url(#eventsFill)" animationDuration={400} />
          <Area type="monotone" dataKey="logins" name="Logins" stroke="#a855f7" strokeWidth={2}
                fill="url(#loginsFill)" animationDuration={400} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}