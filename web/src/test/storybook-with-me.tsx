import { useState, type ReactNode } from "react";
import type { Decorator } from "@storybook/nextjs-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import type { CurrentUser } from "@/features/auth/types";

// Dựng QueryClient cho story của component dùng TanStack Query. Storybook không có API: nạp sẵn người
// đang đăng nhập (hoặc null = khách) vào ["me"] và đặt staleTime vô hạn để useMe không gọi mạng.
function MeProvider({ user, children }: { user: CurrentUser | null; children: ReactNode }) {
  // useState: một QueryClient cho cả vòng đời story (không dựng lại mỗi lần render)
  const [client] = useState(() => {
    const created = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    });
    created.setQueryData(ME_QUERY_KEY, user);
    return created;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export const withMe = (user: CurrentUser | null): Decorator =>
  function MeDecorator(Story) {
    return (
      <MeProvider user={user}>
        <Story />
      </MeProvider>
    );
  };
