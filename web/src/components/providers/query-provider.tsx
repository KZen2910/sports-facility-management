"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { isApiError } from "@/lib/api";

// Lỗi 4xx (sai dữ liệu, không có quyền, trùng giờ...) gọi lại cũng không khác: không thử lại.
// Lỗi mạng (status 0) và lỗi 5xx thử lại tối đa 2 lần.
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Có dữ liệu từ server render thì không fetch lại ngay khi trang vừa mở
        staleTime: 60 * 1000,
        retry: shouldRetry,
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
