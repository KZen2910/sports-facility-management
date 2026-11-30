import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { Mock } from "vitest";
import { ApiError } from "@/lib/api";

export * from "./fixtures";

// Dùng chung cho test component của live-chat: dựng QueryClient, bảng route giả cho apiFetch, EventSource giả
// và dữ liệu mẫu. Không import vào mã chạy thật.

export function renderWithClient(ui: ReactElement, client?: QueryClient) {
  const queryClient =
    client ??
    new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
  return { ...view, queryClient };
}

type Handler = (init: { method: string; json: unknown; path: string }) => unknown;

export const apiError = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "english message", details);

/**
 * Gắn bảng route cho apiFetch giả. Khoá "GET /api/chat/start", "POST /api/chat/conversations/:id/messages"
 * (`:id` khớp một số). Không có route → 404 NOT_FOUND. Handler ném lỗi thì apiFetch từ chối.
 */
export function mockApi(apiFetch: Mock, table: Record<string, Handler | unknown>) {
  const entries = Object.entries(table).map(([key, value]) => {
    const [method, pattern] = key.split(" ");
    const regex = new RegExp(`^${pattern.replace(/:id/g, "\\d+")}$`);
    return { method, regex, value };
  });
  apiFetch.mockImplementation(
    async (path: string, options: { method?: string; json?: unknown } = {}) => {
      const method = options.method ?? "GET";
      const clean = path.split("?")[0];
      const hit = entries.find((e) => e.method === method && e.regex.test(clean));
      if (!hit) throw new ApiError(404, "NOT_FOUND", "x");
      return typeof hit.value === "function"
        ? (hit.value as Handler)({ method, json: options.json, path })
        : hit.value;
    },
  );
}

export const callsTo = (apiFetch: Mock, method: string, pathPattern: RegExp) =>
  apiFetch.mock.calls.filter(
    ([path, options]) =>
      (options?.method ?? "GET") === method && pathPattern.test(String(path).split("?")[0]),
  );

export class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static reset() {
    FakeEventSource.instances = [];
  }
  static get last() {
    return FakeEventSource.instances[FakeEventSource.instances.length - 1];
  }
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  private listeners = new Map<
    string,
    Array<(event: { data: string; lastEventId: string }) => void>
  >();
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, listener: (event: { data: string; lastEventId: string }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.readyState = 2;
    this.closed = true;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  emit(type: string, data: unknown, lastEventId = "") {
    const raw = typeof data === "string" ? data : JSON.stringify(data);
    for (const listener of this.listeners.get(type) ?? []) listener({ data: raw, lastEventId });
  }
  fail(readyState: 0 | 2 = 0) {
    this.readyState = readyState;
    this.onerror?.();
  }
}
