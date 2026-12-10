import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import type { ReactElement } from "react";
import type { McpTokenView } from "../../mcp-api";

// Dùng chung cho test của mục MCP. Token giả sinh lúc chạy (không cứng chuỗi sfm_pat_ + 43 ký tự:
// gitleaks có luật riêng).

export const fakeSecret = (): string => `sfm_pat_${randomBytes(32).toString("base64url")}`;

export const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const apiError = (status: number, code: string, message = "x") =>
  json(status, { error: { code, message } });

export const tokenView = (over: Partial<McpTokenView> = {}): McpTokenView => ({
  id: 1,
  name: "Laptop công ty",
  scope: "READ",
  display: "sfm_pat_…9QzK",
  createdAt: "2026-12-01T03:00:00.000Z",
  expiresAt: "2026-12-31T17:30:00.000Z",
  lastUsedAt: null,
  status: "ACTIVE",
  ...over,
});

export const listBody = (tokens: McpTokenView[], enabled = true) => ({
  data: { tokens },
  meta: { enabled, maxActive: 5 },
});

export const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

export function renderWithClient(ui: ReactElement, client = newClient()) {
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}
