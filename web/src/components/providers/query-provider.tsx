"use client";

import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { clearAllRecent } from "@/features/auth/clear-recent-search";
import { isApiError } from "@/lib/api";
import { retryUnlessClientError } from "@/lib/retry";

// Lỗi 4xx không thử lại; lỗi mạng và 5xx thử lại tối đa 2 lần (quy tắc chung ở lib/retry.ts).

/**
 * Phiên hết hạn (401 / SESSION_EXPIRED) ở bất kỳ query nào: xoá "Gần đây" của khung Tìm nhanh, vì người
 * dùng sau trên cùng trình duyệt không được thấy lịch sử của người trước dù người trước không bấm
 * Đăng xuất (ux-power BR-07).
 */
export function clearRecentOnSessionLoss(error: unknown): void {
  if (isApiError(error) && (error.status === 401 || error.code === "SESSION_EXPIRED")) {
    clearAllRecent();
  }
}

function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: clearRecentOnSessionLoss }),
    defaultOptions: {
      queries: {
        // Có dữ liệu từ server render thì không fetch lại ngay khi trang vừa mở
        staleTime: 60 * 1000,
        retry: retryUnlessClientError(2),
      },
      mutations: { retry: false },
    },
  });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  // useState: mỗi phiên trình duyệt một QueryClient, không dùng chung giữa các request trên server
  const [queryClient] = useState(makeQueryClient);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
