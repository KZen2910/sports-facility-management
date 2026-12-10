import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import QuickSearchDialog from "./quick-search-dialog";
import type { QuickSearchData } from "./types";
import { response } from "./fixtures";

// Dụng cụ chung cho test của khung Tìm nhanh (jsdom thiếu ResizeObserver và scrollIntoView mà cmdk dùng).

export const push = vi.fn();

export function installDomStubs() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
}

export const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const okResponse = (data: QuickSearchData) => jsonResponse(200, response(data));

export function renderDialog(role: "ADMIN" | "STAFF" = "ADMIN", userId = 7) {
  const onOpenChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <QuickSearchDialog open onOpenChange={onOpenChange} role={role} userId={userId} />
    </QueryClientProvider>,
  );
  return { ...view, onOpenChange };
}
