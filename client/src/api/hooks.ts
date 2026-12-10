import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CustomerDetail,
  CustomerQuery,
  CustomerSummary,
  MetricsQuery,
  MetricsSummary,
  NoteRecord,
  Paginated,
  PlanBreakdown,
  TimeseriesPoint,
} from "@churn/shared";
import { getJson, sendJson } from "./client";

export function useSummary(q: MetricsQuery) {
  return useQuery({
    queryKey: ["summary", q.months, q.plan ?? "all"],
    queryFn: () => getJson<MetricsSummary>("/api/metrics/summary", { months: q.months, plan: q.plan }),
    placeholderData: keepPreviousData,
  });
}

export function useTimeseries(q: MetricsQuery) {
  return useQuery({
    queryKey: ["timeseries", q.months, q.plan ?? "all"],
    queryFn: () => getJson<TimeseriesPoint[]>("/api/metrics/timeseries", { months: q.months, plan: q.plan }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function usePlanBreakdown() {
  return useQuery({
    queryKey: ["plans"],
    queryFn: () => getJson<PlanBreakdown[]>("/api/metrics/plans"),
    staleTime: 60_000,
  });
}

export function useCustomers(q: CustomerQuery) {
  return useQuery({
    queryKey: ["customers", q],
    queryFn: () =>
      getJson<Paginated<CustomerSummary>>("/api/customers", {
        page: q.page,
        pageSize: q.pageSize,
        q: q.q,
        status: q.status,
        plan: q.plan,
        risk: q.risk,
        sort: q.sort,
        order: q.order,
      }),
    placeholderData: keepPreviousData,
  });
}

export function useCustomer(id: number) {
  return useQuery({
    queryKey: ["customer", id],
    queryFn: () => getJson<CustomerDetail>(`/api/customers/${id}`),
  });
}

export function useAddNote(customerId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { author: string; body: string }) =>
      sendJson<NoteRecord>("POST", `/api/customers/${customerId}/notes`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["customer", customerId] }),
  });
}

export function useDeleteNote(customerId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (noteId: number) => sendJson<void>("DELETE", `/api/notes/${noteId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["customer", customerId] }),
  });
}