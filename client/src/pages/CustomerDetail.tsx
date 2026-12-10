import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAddNote, useCustomer, useDeleteNote } from "../api/hooks";
import { ApiError } from "../api/client";
import { ActivityChart } from "../components/Charts";
import { Avatar, Card, EmptyState, ErrorState, PlanPill, RiskBadge, StatusPill } from "../components/ui";
import { formatCents, formatDate, relativeDays, timeAgo } from "../lib/format";

function DetailSkeleton() {
  return (
    <div className="page">
      <div className="card"><div className="skeleton" style={{ height: 90, margin: 12 }} /></div>
      <div className="detail-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card"><div className="skeleton chart" style={{ height: 220 }} /></div>
          <div className="card"><div className="skeleton" style={{ height: 180, margin: 12 }} /></div>
        </div>
        <div className="card"><div className="skeleton" style={{ height: 260, margin: 12 }} /></div>
      </div>
    </div>
  );
}

export default function CustomerDetail() {
  const { id } = useParams();
  const customerId = Number(id);
  const { data: c, isLoading, isError, error, refetch } = useCustomer(customerId);
  const addNote = useAddNote(customerId);
  const deleteNote = useDeleteNote(customerId);
  const [draft, setDraft] = useState("");

  if (isLoading) return <DetailSkeleton />;

  if (isError) {
    return (
      <div className="page">
        <div className="crumbs"><Link to="/customers">← Customers</Link></div>
        <ErrorState
          message={error instanceof ApiError && error.status === 404 ? "Customer not found." : "Could not load this customer."}
          onRetry={() => refetch()}
        />
      </div>
    );
  }
  if (!c) return null;

  const submitNote = async () => {
    const body = draft.trim();
    if (!body) return;
    await addNote.mutateAsync({ author: "You", body });
    setDraft("");
  };

  const maxPoints = Math.max(1, ...c.risk.reasons.map((r) => r.points));

  return (
    <div className="page fade-in">
      <div className="crumbs">
        <Link to="/customers">Customers</Link> <span>/</span> <span>#{c.id}</span>
      </div>

      {/* Header */}
      <section className="card">
        <div className="detail-head">
          <Avatar name={c.name} size={52} />
          <div className="title">
            <h2>{c.name}</h2>
            <div className="meta">
              <span>{c.company}</span>·<span>{c.industry}</span>·<span>{c.country}</span>·<span>{c.email}</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <StatusPill status={c.status} />
            <PlanPill plan={c.plan} />
            <RiskBadge risk={c.risk} />
          </div>
        </div>
        <div className="stat-strip">
          <div className="stat"><div className="label">MRR</div><div className="value">{formatCents(c.mrrCents)}</div></div>
          <div className="stat"><div className="label">Customer since</div><div className="value">{formatDate(c.createdAt)}</div></div>
          <div className="stat"><div className="label">Last active</div><div className="value">{relativeDays(c.daysSinceLastActive)}</div></div>
          <div className="stat">
            <div className="label">{c.status === "churned" ? "Churned on" : "Failed payments (90d)"}</div>
            <div className="value">{c.status === "churned" ? formatDate(c.churnedAt) : c.failedPayments}</div>
          </div>
        </div>
      </section>

      <div className="detail-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card title="Activity" subtitle="Logins and product events, last 60 days">
            {c.activity.length === 0 ? (
              <EmptyState icon="💤" title="No recent activity" message="This account has no recorded activity in the last 60 days." />
            ) : (
              <ActivityChart data={c.activity} />
            )}
          </Card>

          <Card title="Subscription history" subtitle="Plan segments, upgrades, downgrades and cancellations">
            <div className="timeline">
              {c.subscriptions.map((s, i) => (
                <div className="timeline-item" key={s.id}>
                  <span className={`timeline-dot ${i === 0 && !s.endedAt ? "current" : s.cancelledAt ? "cancelled" : ""}`} />
                  <div className="timeline-body">
                    <div>
                      <span className="cell-strong">{s.plan}</span>{" "}
                      <span className="num cell-sub">· {formatCents(s.mrrCents)}/mo</span>
                    </div>
                    <div className="sub">
                      {formatDate(s.startedAt)} → {s.endedAt ? formatDate(s.endedAt) : "present"}
                      {s.cancellationReason && <> · cancelled: {s.cancellationReason}</>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Payments" subtitle="Most recent billing events">
            {c.payments.length === 0 ? (
              <EmptyState icon="🧾" title="No payments" message="No billing records found for this customer." />
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr><th>Invoice</th><th>Date</th><th>Amount</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {c.payments.map((p) => (
                      <tr key={p.id} style={{ cursor: "default" }}>
                        <td className="num cell-sub">{p.invoiceNo}</td>
                        <td>{formatDate(p.paidAt)}</td>
                        <td className="num cell-strong">{formatCents(p.amountCents)}</td>
                        <td><span className={`pill pay-${p.status}`}>{p.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card title="Churn risk breakdown" subtitle="Rule-based score from live signals">
            <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 10 }}>
              <div className="score-ring">
                <svg width="84" height="84" viewBox="0 0 84 84">
                  <circle cx="42" cy="42" r="36" fill="none" stroke="#edf0f6" strokeWidth="8" />
                  <circle
                    cx="42" cy="42" r="36" fill="none"
                    stroke={c.risk.band === "high" ? "#f43f5e" : c.risk.band === "medium" ? "#f59e0b" : "#10b981"}
                    strokeWidth="8" strokeLinecap="round"
                    strokeDasharray={`${(c.risk.score / 100) * 226} 226`}
                    transform="rotate(-90 42 42)"
                  />
                </svg>
                <span className="num">{c.risk.score}</span>
              </div>
              <div style={{ flex: 1 }}>
                <RiskBadge risk={c.risk} showMeter={false} />
                <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--ink-400)" }}>
                  {c.status === "churned"
                    ? "This account has already churned — no proactive risk scoring applies."
                    : c.risk.reasons.length === 0
                      ? "No risk signals detected. This account looks healthy."
                      : `${c.risk.reasons.length} signal${c.risk.reasons.length > 1 ? "s" : ""} contributing to the score.`}
                </p>
              </div>
            </div>
            {c.risk.reasons.map((r) => (
              <div className="reason-row" key={r.label}>
                <div style={{ flex: 1 }}>
                  <div>{r.label}</div>
                  <div className="risk-meter" style={{ width: "100%", marginTop: 5 }}>
                    <i style={{ width: `${(r.points / maxPoints) * 100}%`, background: "var(--danger-500)" }} />
                  </div>
                </div>
                <span className="pts">+{r.points}</span>
              </div>
            ))}
          </Card>

          <Card title="Internal notes" subtitle="Visible to your team only">
            <textarea
              className="input"
              placeholder="Add a note about this account…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submitNote();
              }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
              <span style={{ fontSize: 11.5, color: "var(--ink-400)" }}>⌘/Ctrl + Enter to save</span>
              <button className="btn btn-primary btn-sm" onClick={submitNote} disabled={!draft.trim() || addNote.isPending}>
                {addNote.isPending ? "Saving…" : "Add note"}
              </button>
            </div>
            {addNote.isError && <div className="error-box" style={{ marginTop: 10 }}>Could not save the note.</div>}
            <div style={{ marginTop: 14 }}>
              {c.notes.length === 0 ? (
                <EmptyState icon="📝" title="No notes yet" message="Capture context about this account for your team." />
              ) : (
                c.notes.map((n) => (
                  <div className="note" key={n.id}>
                    <div className="head">
                      <span><strong>{n.author}</strong> · {timeAgo(n.createdAt)}</span>
                      <button
                        className="btn btn-sm btn-danger-ghost"
                        style={{ height: 24, padding: "0 8px" }}
                        onClick={() => deleteNote.mutate(n.id)}
                        aria-label="Delete note"
                      >
                        Delete
                      </button>
                    </div>
                    <div className="body">{n.body}</div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}