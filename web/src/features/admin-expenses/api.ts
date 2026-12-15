"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { ANALYTICS_KEY } from "@/features/admin-analytics/api";
import type { AnalyticsResponse } from "@/features/admin-analytics/types";
import type { ExpenseInput, ExpenseItem, ExpensesData, ExpenseUpdate } from "./types";

// Dữ liệu trang Chi phí (design 4.3, 4.4). Key gốc "admin-expenses" (startSession xoá khi đổi tài
// khoản). Mọi mutation xong thì làm mới CẢ ["admin-expenses"] và ["admin-analytics"] để trang Thống
// kê (tab khác, sau "Làm mới") thấy số mới. 401 → adminFetch-like redirect do trang xử lý.

export const EXPENSES_KEY = ["admin-expenses"] as const;
export const expenseKeys = {
  list: (month: string, venueId: number | null) => [...EXPENSES_KEY, { month, venueId }] as const,
};

const BASE = "/api/admin/expenses";

export function useExpenses(month: string, venueId: number | null) {
  return useQuery({
    queryKey: expenseKeys.list(month, venueId),
    queryFn: ({ signal }) => {
      const search = new URLSearchParams({ month });
      if (venueId !== null) search.set("venueId", String(venueId));
      return apiFetch<AnalyticsResponse<ExpensesData>>(`${BASE}?${search}`, {
        signal,
        cache: "no-store",
      });
    },
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

function useAfterWrite() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: EXPENSES_KEY }),
      queryClient.invalidateQueries({ queryKey: ANALYTICS_KEY }),
    ]);
}

export function useCreateExpense() {
  const after = useAfterWrite();
  return useMutation({
    mutationFn: async (input: ExpenseInput) => {
      const { data } = await apiFetch<{ data: ExpenseItem }>(BASE, { method: "POST", json: input });
      return data;
    },
    onSettled: after,
  });
}

export function useUpdateExpense(id: number) {
  const after = useAfterWrite();
  return useMutation({
    mutationFn: async (input: ExpenseUpdate) => {
      const { data } = await apiFetch<{ data: ExpenseItem }>(`${BASE}/${id}`, {
        method: "PUT",
        json: input,
      });
      return data;
    },
    onSettled: after,
  });
}

export function useDeleteExpense() {
  const after = useAfterWrite();
  return useMutation({
    mutationFn: async ({ id, version }: { id: number; version: number }) => {
      await apiFetch<undefined>(`${BASE}/${id}?version=${version}`, { method: "DELETE" });
    },
    onSettled: after,
  });
}

export function useMarkNoExpense() {
  const after = useAfterWrite();
  return useMutation({
    mutationFn: async (input: { month: string; venueId: number; marked: boolean }) => {
      if (input.marked) {
        await apiFetch(`${BASE}/no-expense`, {
          method: "PUT",
          json: { month: input.month, venueId: input.venueId },
        });
      } else {
        const search = new URLSearchParams({ month: input.month, venueId: String(input.venueId) });
        await apiFetch<undefined>(`${BASE}/no-expense?${search}`, { method: "DELETE" });
      }
    },
    onSettled: after,
  });
}
