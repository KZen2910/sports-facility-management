"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { refreshAfterCancel } from "@/features/admin-bookings/api";
import { apiFetch } from "@/lib/api";
import type { CreateStaffInput, DeactivateCustomerBody } from "@/lib/validation/people";
import { actionErrorOutcome } from "./errors";
import { customersQuery, staffQuery, type CustomerParams, type StaffParams } from "./search-params";
import type {
  CreateStaffResult,
  CustomerDetailResponse,
  CustomerListResponse,
  CustomerStatusResult,
  ResetPasswordResult,
  StaffItem,
  StaffListResponse,
} from "./types";

// Dữ liệu của /admin/staff, /admin/customers (people design 4.3). Key ['admin', …]: startSession xoá
// khi người khác đăng nhập trên cùng trình duyệt (không lộ email / SĐT của phiên trước). 401 / 403
// do trang xử lý. Mật khẩu tạm (BR-15) chỉ nằm trong state của mutation (gcTime 0, nơi gọi reset()
// khi đóng hộp): KHÔNG ghi vào query cache, URL, storage, toast.

export const STAFF_KEY = ["admin", "staff"] as const;
export const CUSTOMERS_KEY = ["admin", "customers"] as const;
export const staffListKey = (params: StaffParams) => [...STAFF_KEY, params] as const;
export const customerListKey = (params: CustomerParams) => [...CUSTOMERS_KEY, params] as const;
export const customerKey = (id: number) => ["admin", "customer", id] as const;

const withQuery = (path: string, query: string) => (query ? `${path}?${query}` : path);

export function useStaffList(params: StaffParams) {
  return useQuery({
    queryKey: staffListKey(params),
    queryFn: ({ signal }) =>
      apiFetch<StaffListResponse>(withQuery("/api/admin/staff", staffQuery(params)), {
        signal,
        cache: "no-store",
      }),
    staleTime: 0,
    // Đổi trang / bộ lọc giữ danh sách cũ (mờ, aria-busy) tới khi có dữ liệu mới
    placeholderData: keepPreviousData,
  });
}

export function useCustomerList(params: CustomerParams) {
  return useQuery({
    queryKey: customerListKey(params),
    queryFn: ({ signal }) =>
      apiFetch<CustomerListResponse>(withQuery("/api/admin/customers", customersQuery(params)), {
        signal,
        cache: "no-store",
      }),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useCustomer(id: number | null) {
  return useQuery({
    queryKey: customerKey(id ?? 0),
    queryFn: ({ signal }) =>
      apiFetch<CustomerDetailResponse>(`/api/admin/customers/${id}`, {
        signal,
        cache: "no-store",
      }),
    // Mã sai dạng → không gọi API (AC-06.3)
    enabled: id !== null,
    staleTime: 0,
  });
}

/** Lỗi ghi mà đối tượng đã đổi (404 / 409): tải lại danh sách để hiện trạng thái mới. */
const refreshIfStale = (queryClient: QueryClient, error: unknown, keys: readonly unknown[][]) => {
  if (actionErrorOutcome(error).kind !== "stale") return;
  for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
};

const refreshStaff = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: STAFF_KEY });

function useStaffMutation<V, T>(mutationFn: (v: V) => Promise<T>, gcTime?: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    ...(gcTime === undefined ? {} : { gcTime }),
    onSuccess: () => void refreshStaff(queryClient),
    onError: (error) => refreshIfStale(queryClient, error, [[...STAFF_KEY]]),
  });
}

/** Thêm nhân viên. Kết quả có mật khẩu tạm: gcTime 0, nơi gọi reset() khi đóng hộp mật khẩu. */
export const useCreateStaff = () =>
  useStaffMutation(
    async (input: CreateStaffInput) =>
      (
        await apiFetch<{ data: CreateStaffResult }>("/api/admin/staff", {
          method: "POST",
          json: input,
        })
      ).data,
    0,
  );

/** Đặt lại mật khẩu (thu hồi mọi phiên). Như trên: gcTime 0 + reset() khi đóng hộp. */
export const useResetStaffPassword = () =>
  useStaffMutation(
    async (id: number) =>
      (
        await apiFetch<{ data: ResetPasswordResult }>(`/api/admin/staff/${id}/reset-password`, {
          method: "POST",
        })
      ).data,
    0,
  );

export const useAssignVenues = () =>
  useStaffMutation(
    async ({ id, venueIds }: { id: number; venueIds: number[] }) =>
      (
        await apiFetch<{ data: StaffItem }>(`/api/admin/staff/${id}/venues`, {
          method: "PUT",
          json: { venueIds },
        })
      ).data,
  );

export const useSetStaffStatus = () =>
  useStaffMutation(
    async ({ id, isActive }: { id: number; isActive: boolean }) =>
      (
        await apiFetch<{ data: StaffItem }>(`/api/admin/staff/${id}/status`, {
          method: "PATCH",
          json: { isActive },
        })
      ).data,
  );

export type CustomerStatusVariables = {
  id: number;
  body: DeactivateCustomerBody | { isActive: true };
};

export const setCustomerStatus = async ({ id, body }: CustomerStatusVariables) =>
  (
    await apiFetch<{ data: CustomerStatusResult }>(`/api/admin/customers/${id}/status`, {
      method: "PATCH",
      json: body,
    })
  ).data;

/** Khoá của mutation ngừng / mở khách: bảng chi tiết biết đang gửi để Esc không đóng hộp. */
export const CUSTOMER_STATUS_MUTATION_KEY = ["admin", "customer-status"] as const;

export function useSetCustomerStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: CUSTOMER_STATUS_MUTATION_KEY,
    mutationFn: setCustomerStatus,
    onSuccess: (_, { id }) => {
      void queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY });
      void queryClient.invalidateQueries({ queryKey: customerKey(id) });
      // Đơn có thể vừa bị huỷ: danh sách đơn, lịch tổng, lịch nhân viên, lưới giờ trống
      void refreshAfterCancel(queryClient);
    },
    onError: (error, { id }) =>
      refreshIfStale(queryClient, error, [[...CUSTOMERS_KEY], [...customerKey(id)]]),
  });
}
