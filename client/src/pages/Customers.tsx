import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { CustomerQuery, PlanName, RiskBand } from "@churn/shared";
import { PLAN_NAMES, RISK_BANDS, SORT_FIELDS, STATUSES } from "@churn/shared";
import { useCustomers } from "../api/hooks";
import { Avatar, EmptyState, ErrorState, PlanPill, RiskBadge, StatusPill } from "../components/ui";
import { formatCents, formatDate, formatNumber, relativeDays } from "../lib/format";

const PAGE_SIZES = [10, 20, 50] as const;

const COLUMNS: { key: CustomerQuery["sort"]; label: string; sortable: boolean }[] = [
  { key: "name", label: "Customer", sortable: true },
  { key: "createdAt", label: "Joined", sortable: true },
  { key: "mrrCents", label: "MRR", sortable: true },
  { key: "risk", label: "Churn risk", sortable: true },
];

export default function Customers() {
  const [params, setParams] = useSearchParams();
  const [searchDraft, setSearchDraft] = useState(params.get("q") ?? "");

  const q: CustomerQuery = {
    page: Math.max(1, Number(params.get("page") ?? 1)),
    pageSize: PAGE_SIZES.includes(Number(params.get("pageSize")) as 10) ? Number(params.get("pageSize")) : 20,
    q: params.get("q") || undefined,
    status: STATUSES.includes(params.get("status") as never) ? (params.get("status") as CustomerQuery["status"]) : undefined,
    plan: PLAN_NAMES.includes(params.get("plan") as PlanName) ? (params.get("plan") as PlanName) : undefined,
    risk: RISK_BANDS.includes(params.get("risk") as RiskBand) ? (params.get("risk") as RiskBand) : undefined,
    sort: SORT_FIELDS.includes(params.get("sort") as never) ? (params.get("sort") as CustomerQuery["sort"]) : "risk",
    order: params.get("order") === "asc" ? "asc" : "desc",
  };

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    // Filter changes reset to page 1 (except page itself).
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  const setMany = (entries: [string, string | null][]) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of entries) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    next.delete("page");
    setParams(next, { replace: true });
  };

  // Debounced search box -> URL param.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== searchDraft) setParam("q", searchDraft || null);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const list = useCustomers(q);
  const data = list.data;

  const toggleSort = (key: CustomerQuery["sort"]) => {
    if (q.sort === key) {
      setParam("order", q.order === "asc" ? "desc" : "asc");
    } else {
      setMany([["sort", key], ["order", key === "name" ? "asc" : "desc"]]);
    }
  };

  const totalPages = data?.totalPages ?? 1;
  const from = data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.total, data.page * data.pageSize) : 0;
  const hasFilters = !!(q.q || q.status || q.plan || q.risk);

  return (
    <>
      <div className="topbar">
        <div style={{ flex: 1 }}>
          <h1>Customers</h1>
          <div className="subtitle">
            {data ? `${formatNumber(data.total)} customers` : "Loading…"} · server-side search, filters and sorting
          </div>
        </div>
      </div>

      <div className="page">
        <div className="toolbar">
          <div className="search-wrap">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
            </svg>
            <input
              className="search-input"
              placeholder="Search name, email or company…"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              aria-label="Search customers"
            />
          </div>
          <select className="select" value={q.status ?? ""} onChange={(e) => setParam("status", e.target.value || null)} aria-label="Status filter">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="churned">Churned</option>
          </select>
          <select className="select" value={q.plan ?? ""} onChange={(e) => setParam("plan", e.target.value || null)} aria-label="Plan filter">
            <option value="">Any plan</option>
            {PLAN_NAMES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className="select" value={q.risk ?? ""} onChange={(e) => setParam("risk", e.target.value || null)} aria-label="Risk filter">
            <option value="">Any risk</option>
            <option value="high">High risk</option>
            <option value="medium">Medium risk</option>
            <option value="low">Low risk</option>
          </select>
          <select className="select" value={q.pageSize} onChange={(e) => setParam("pageSize", e.target.value)} aria-label="Page size">
            {PAGE_SIZES.map((s) => <option key={s} value={s}>{s} / page</option>)}
          </select>
        </div>

        {list.isError && <ErrorState message="Could not load customers." onRetry={() => list.refetch()} />}

        <section className="card">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  {COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      className={col.sortable ? "sortable" : ""}
                      onClick={col.sortable ? () => toggleSort(col.key) : undefined}
                    >
                      {col.label}
                      {q.sort === col.key && <span className="arrow">{q.order === "asc" ? "▲" : "▼"}</span>}
                    </th>
                  ))}
                  <th>Status</th>
                  <th>Plan</th>
                  <th>Last active</th>
                </tr>
              </thead>
              <tbody>
                {!data &&
                  Array.from({ length: 8 }, (_, i) => (
                    <tr key={i}>
                      <td colSpan={7}><div className="skeleton row" /></td>
                    </tr>
                  ))}
                {data?.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link to={`/customers/${c.id}`} className="person">
                        <Avatar name={c.name} />
                        <span className="who">
                          <span className="name">{c.name}</span>
                          <br />
                          <span className="cell-sub">{c.company}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="cell-sub">{formatDate(c.createdAt)}</td>
                    <td className="num cell-strong">{formatCents(c.mrrCents)}</td>
                    <td><RiskBadge risk={c.risk} /></td>
                    <td><StatusPill status={c.status} /></td>
                    <td><PlanPill plan={c.plan} /></td>
                    <td className="cell-sub">{relativeDays(c.daysSinceLastActive)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data && data.items.length === 0 && (
              <EmptyState
                icon="🔍"
                title="No customers match"
                message={hasFilters
                  ? "Try broadening your search or clearing some filters."
                  : "There are no customer records in the database yet."}
                action={hasFilters ? (
                  <button className="btn btn-sm" onClick={() => { setSearchDraft(""); setParams(new URLSearchParams(), { replace: true }); }}>
                    Clear filters
                  </button>
                ) : undefined}
              />
            )}
          </div>
          {data && data.items.length > 0 && (
            <div className="pagination">
              <span>
                {from}–{to} of {formatNumber(data.total)}
              </span>
              <div className="controls">
                <button className="btn btn-sm" disabled={data.page <= 1} onClick={() => setParam("page", String(data.page - 1))}>
                  ← Previous
                </button>
                <span className="num">Page {data.page} / {totalPages}</span>
                <button className="btn btn-sm" disabled={data.page >= totalPages} onClick={() => setParam("page", String(data.page + 1))}>
                  Next →
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}