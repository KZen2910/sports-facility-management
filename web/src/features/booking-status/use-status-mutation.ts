"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { bookingStatusKey } from "./keys";
import type { StatusAction, StatusVariables } from "./types";

// Khung chung của 4 mutation đổi trạng thái đơn (design ux-power 4.1):
//  - `mutationKey` = ["booking-status", <thao tác>] và `variables.bookingId`: usePendingStatus đọc hai
//    thứ này để dựng lớp phủ lạc quan trên MỌI chỗ đang hiện đơn.
//  - Khi thành công, `onApplied` ghi NGAY kết quả máy chủ vừa trả vào cache (đồng bộ, trước khi
//    mutation hết `pending`) rồi tải lại nền. Nhờ vậy lúc lớp phủ biến mất, dữ liệu bên dưới đã đúng:
//    không nháy về trạng thái cũ.
//  - Khi lỗi, KHÔNG làm gì với cache: lớp phủ tự biến mất, đơn về đúng dữ liệu máy chủ (BR-11).

type Options<TData, TVariables extends StatusVariables> = {
  action: StatusAction;
  mutationFn: (variables: TVariables) => Promise<TData>;
  /** Thành công: ghi kết quả vào cache + tải lại nền. Phải chạy đồng bộ (không await). */
  onApplied: (queryClient: QueryClient, data: TData, variables: TVariables) => void;
  /** Lỗi: tải lại dữ liệu nếu đơn đã khác so với màn hình (404 / 409 / 422). */
  onFailed?: (queryClient: QueryClient, error: unknown, variables: TVariables) => void;
};

export function useStatusMutation<TData, TVariables extends StatusVariables>({
  action,
  mutationFn,
  onApplied,
  onFailed,
}: Options<TData, TVariables>) {
  const queryClient = useQueryClient();
  return useMutation<TData, Error, TVariables>({
    mutationKey: bookingStatusKey(action),
    mutationFn,
    onSuccess: (data, variables) => onApplied(queryClient, data, variables),
    onError: (error, variables) => onFailed?.(queryClient, error, variables),
  });
}
