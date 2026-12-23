import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi } from "vitest";
import type { NotificationDto, NotificationsPage } from "./types";

// Dùng chung cho test chuông / danh sách thông báo: QueryClient không thử lại, matchMedia giả, dữ liệu mẫu.

export function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
}

export function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

export function notification(id: number, patch: Partial<NotificationDto> = {}): NotificationDto {
  return {
    id,
    type: "BOOKING_CREATED",
    title: `Đơn mới #${id}`,
    body: "Nguyễn Văn An đặt Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026",
    href: `/admin/bookings?bookingId=${id}`,
    createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    readAt: null,
    ...patch,
  };
}

/** Trang kết quả có id từ `from` giảm dần (mới nhất trước), `count` dòng. */
export function page(from: number, count: number, nextCursor: number | null): NotificationsPage {
  return {
    items: Array.from({ length: count }, (_, i) => notification(from - i)),
    nextCursor,
  };
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** matchMedia giả: `desktop` = khớp "(min-width: 768px)". Trả hàm đổi chế độ. */
export function installMatchMedia(initialDesktop: boolean) {
  let desktop = initialDesktop;
  const listeners = new Set<() => void>();
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  vi.stubGlobal("matchMedia", (query: string) => {
    const isDesktop = query.includes("min-width");
    return {
      get matches() {
        return isDesktop ? desktop : false;
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_: string, listener: () => void) => {
        listeners.delete(listener);
      },
    } as unknown as MediaQueryList;
  });
  return (next: boolean) => {
    desktop = next;
    listeners.forEach((listener) => listener());
  };
}
