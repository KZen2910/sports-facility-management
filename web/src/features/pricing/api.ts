"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { CopyCourtsInput, CopyDaysInput, RuleInput } from "@/lib/validation/pricing";
import { adminFetch } from "@/features/venues/api";
import { isStaleDataError } from "./errors";
import type { CopyCourtsResult, CopyTarget, DayPricing, PricingTable } from "./types";

// Hook TanStack Query cho API bảng giá /api/admin/courts/:id/price-rules (design 2, 4).
// Quyền thật do API kiểm tra (requireRole ADMIN); adminFetch chuyển /login khi phiên hết.

type DataResponse<T> = { data: T };

export const pricingKeys = {
  all: ["admin", "pricing"] as const,
  table: (courtId: number) => ["admin", "pricing", courtId] as const,
  copyTargets: (courtId: number) => ["admin", "pricing", courtId, "copy-targets"] as const,
};

const base = (courtId: number) => `/api/admin/courts/${courtId}/price-rules`;

/**
 * Bảng giá 7 ngày của sân con. staleTime 0: giờ mở cửa / trạng thái có thể vừa đổi ở trang cụm sân,
 * nên mỗi lần mở trang đều tải lại (vẫn hiện dữ liệu cũ trong lúc chờ).
 */
export function usePricing(courtId: number | undefined) {
  return useQuery({
    queryKey: pricingKeys.table(courtId ?? 0),
    queryFn: async ({ signal }) => {
      const { data } = await adminFetch<DataResponse<PricingTable>>(base(courtId ?? 0), { signal });
      return data;
    },
    enabled: courtId !== undefined,
    staleTime: 0,
  });
}

/** Sân đích của "Sao chép sang sân khác": tải khi mở dialog (design 2.6). */
export function useCopyTargets(courtId: number, enabled: boolean) {
  return useQuery({
    queryKey: pricingKeys.copyTargets(courtId),
    queryFn: async ({ signal }) => {
      const { data } = await adminFetch<DataResponse<CopyTarget[]>>(
        `${base(courtId)}/copy-targets`,
        { signal },
      );
      return data;
    },
    enabled,
    staleTime: 0,
  });
}

/** Số khung / độ vừa giờ mở cửa của sân đích đổi theo → đánh dấu mọi danh sách sân đích cũ. */
const invalidateCopyTargets = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    queryKey: pricingKeys.all,
    predicate: (query) => query.queryKey[3] === "copy-targets",
  });

/** Lỗi cho thấy dữ liệu trên màn hình đã cũ → tải lại bảng giá và danh sách sân đích (BUG-01). */
function refreshIfStale(queryClient: QueryClient, courtId: number, error: unknown) {
  if (!isStaleDataError(error)) return;
  void queryClient.invalidateQueries({ queryKey: pricingKeys.table(courtId) });
  void invalidateCopyTargets(queryClient);
}

export type SaveDayVariables = { dayOfWeek: number; rules: RuleInput[] };

/** Lưu cả ngày (BR-12): thay toàn bộ khung của ngày bằng danh sách mới. */
export function useSaveDay(courtId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ dayOfWeek, rules }: SaveDayVariables) => {
      const { data } = await adminFetch<DataResponse<DayPricing>>(
        `${base(courtId)}/days/${dayOfWeek}`,
        { method: "PUT", json: { rules } },
      );
      return data;
    },
    onSuccess: (day) => {
      queryClient.setQueryData<PricingTable>(pricingKeys.table(courtId), (table) =>
        table
          ? {
              ...table,
              days: table.days.map((d) => (d.dayOfWeek === day.dayOfWeek ? day : d)),
            }
          : table,
      );
      void invalidateCopyTargets(queryClient);
    },
    onError: (error) => refreshIfStale(queryClient, courtId, error),
  });
}

/** Sao chép khung của một ngày sang các ngày khác (US-03); API trả cả bảng 7 ngày. */
export function useCopyDays(courtId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CopyDaysInput) => {
      const { data } = await adminFetch<DataResponse<PricingTable>>(`${base(courtId)}/copy-days`, {
        method: "POST",
        json: input,
      });
      return data;
    },
    onSuccess: (table) => {
      queryClient.setQueryData(pricingKeys.table(courtId), table);
      void invalidateCopyTargets(queryClient);
    },
    onError: (error) => refreshIfStale(queryClient, courtId, error),
  });
}

/** Sao chép bảng giá 7 ngày sang các sân con khác cùng môn (US-04). */
export function useCopyCourts(courtId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CopyCourtsInput) => {
      const { data } = await adminFetch<DataResponse<CopyCourtsResult>>(
        `${base(courtId)}/copy-courts`,
        { method: "POST", json: input },
      );
      return data;
    },
    // Bảng giá của các sân đích và danh sách sân đích đều đổi
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: pricingKeys.all }),
    // Sân đích vừa bị thu hẹp giờ → danh sách tải lại, fitsOpeningHours cập nhật
    onError: (error) => refreshIfStale(queryClient, courtId, error),
  });
}
