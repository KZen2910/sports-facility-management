import { vi } from "vitest";

// Dùng chung cho test component của widget chat (jsdom không có matchMedia).

export function stubMatchMedia(initial: Record<string, boolean> = {}) {
  const state: Record<string, boolean> = { ...initial };
  const listeners = new Map<string, Set<() => void>>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return state[query] ?? false;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => {
      if (!listeners.has(query)) listeners.set(query, new Set());
      listeners.get(query)?.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      listeners.get(query)?.delete(listener);
    },
  }));
  return {
    set(query: string, value: boolean) {
      state[query] = value;
      listeners.get(query)?.forEach((listener) => listener());
    },
  };
}

export const DESKTOP = "(min-width: 640px)";
export const REDUCED = "(prefers-reduced-motion: reduce)";

export const USERS = {
  guest: null,
  customer: { id: 5, name: "Nguyễn Văn An", email: "a@x.vn", phone: null, role: "CUSTOMER" },
  customer2: { id: 6, name: "Lê Thị Bích", email: "b@x.vn", phone: null, role: "CUSTOMER" },
  staff: { id: 7, name: "Trần Văn Bình", email: "c@x.vn", phone: null, role: "STAFF" },
  admin: { id: 8, name: "Quản Lý", email: "d@x.vn", phone: null, role: "ADMIN" },
} as const;

/**
 * Các lời gọi fetch KHÔNG thuộc /api/ai/*: khách vãng lai và Khách hàng hỏi /api/ai/status mỗi lần mở khung
 * (ai-assistant design 2.2). Test "bot không gọi API của chat" dùng hàm này để bỏ qua lời gọi đó.
 */
export const requestsOutsideAi = (spy: { mock: { calls: unknown[][] } }): unknown[][] =>
  spy.mock.calls.filter(([input]) => !String(input).startsWith("/api/ai/"));

/** Thẻ xác nhận mẫu (dạng API trả về). Giờ: 18:00 – 19:00 ngày 11/12/2026 giờ VN. */
export const apiCard = (overrides: Record<string, unknown> = {}) => ({
  id: "6f1b0a52-3c3e-4f0a-9a43-1d2f6f0c9b11",
  kind: "BOOK",
  status: "PENDING",
  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  venue: { slug: "san-abc", name: "Sân ABC" },
  court: { id: 7, name: "Sân 2", sport: "Pickleball" },
  startAt: "2026-12-11T11:00:00.000Z",
  endAt: "2026-12-11T12:00:00.000Z",
  totalPrice: "120000",
  bookingId: null,
  ...overrides,
});

/** Phản hồi JSON giả cho fetch (đủ cho apiFetch: ok, status, text). */
export const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const errorResponse = (
  status: number,
  code: string,
  details?: unknown,
  message = "Lỗi kỹ thuật không được hiện",
): Response => jsonResponse({ error: { code, message, ...(details ? { details } : {}) } }, status);
