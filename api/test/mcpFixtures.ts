import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createServer, type Server as HttpServer } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { vi } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { McpTokenScope, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { errorHandler, notFoundHandler } from "../src/middlewares/errorHandler";
import { MCP_TOKEN_PREFIX } from "../src/modules/mcp/mcp.config";
import { hashToken } from "../src/modules/mcp/mcpTokens.service";
import { resetSportsCache } from "../src/modules/ai/tools/shared";
import { createCustomer, rule, setRules } from "./bookingFixtures";
import { mkTask, mkUser, assign } from "./taskFixtures";
import { createBookingRow, createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu và tiện ích dùng chung cho test MCP (test-cases mcp-server, mục Quy ước).
// "Bây giờ" = Thứ Năm 10/12/2026 14:05 giờ VN. Token giả SINH LÚC CHẠY (không viết chuỗi sfm_pat_ + 43 ký
// tự vào mã để gitleaks không báo nhầm). Không gọi dịch vụ AI nào.

export const NOW = new Date("2026-12-10T07:05:00.000Z");
export const TODAY = "2026-12-10";
export const TOMORROW = "2026-12-11";
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

export const vn = (date: string, hhmm: string): Date => new Date(`${date}T${hhmm}:00+07:00`);
export const plusDays = (date: string, days: number): string =>
  new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);

export const freezeNow = (at: Date = NOW): void => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at);
  resetSportsCache();
};

// MCP_ENABLED là biến đọc mỗi request (mcpGate, controller): test bật / tắt bằng cách gán
export const setMcpEnabled = (on: boolean): void => {
  env.MCP_ENABLED = on;
};

export const newTokenString = (): string =>
  `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;

// Chèn token thẳng vào DB (dựng hết hạn / thu hồi / tài khoản demo mà không bị API chặn)
export const insertToken = async (
  userId: number,
  opts: {
    scope?: McpTokenScope;
    name?: string;
    expiresAt?: Date;
    revokedAt?: Date | null;
    lastUsedAt?: Date | null;
    createdAt?: Date;
  } = {},
) => {
  const token = newTokenString();
  const row = await prisma.mcpToken.create({
    data: {
      userId,
      name: opts.name ?? `Token ${uid()}`,
      scope: opts.scope ?? McpTokenScope.READ,
      tokenHash: hashToken(token),
      tokenPrefix: MCP_TOKEN_PREFIX,
      last4: token.slice(-4),
      expiresAt: opts.expiresAt ?? new Date(Date.now() + 30 * DAY),
      revokedAt: opts.revokedAt ?? null,
      lastUsedAt: opts.lastUsedAt ?? null,
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    },
  });
  return { token, row };
};

export const ACCEPT = "application/json, text/event-stream";

// POST /api/mcp bằng JSON-RPC thô (supertest)
export const rpc = (
  token: string | undefined,
  body: unknown = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
  headers: Record<string, string> = {},
) => {
  let req = request(app)
    .post("/api/mcp")
    .set("Accept", ACCEPT)
    .set("Content-Type", "application/json");
  if (token !== undefined) req = req.set("Authorization", `Bearer ${token}`);
  for (const [k, v] of Object.entries(headers)) req = req.set(k, v);
  return req.send(body as object);
};

export const listTools = (token: string) => rpc(token);

export const callRaw = (token: string, name: string, args: unknown = {}) =>
  rpc(token, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } });

// ----- Máy chủ thật + Client của SDK -----
let server: HttpServer | undefined;
let baseUrl = "";

export const startServer = async (): Promise<string> => {
  if (server) return baseUrl;
  const created = createServer(app);
  await new Promise<void>((resolve) => created.listen(0, "127.0.0.1", resolve));
  server = created;
  baseUrl = `http://127.0.0.1:${(created.address() as AddressInfo).port}/api/mcp`;
  return baseUrl;
};

export const stopServer = async (): Promise<void> => {
  const current = server;
  server = undefined;
  if (!current) return;
  current.closeAllConnections();
  await new Promise<void>((resolve) => current.close(() => resolve()));
};

const clients: Client[] = [];

export const connect = async (token: string, headers: Record<string, string> = {}) => {
  const url = await startServer();
  const client = new Client({ name: "qa-client", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${token}`, ...headers } },
  });
  await client.connect(transport);
  clients.push(client);
  return client;
};

export const closeClients = async (): Promise<void> => {
  await Promise.all(clients.splice(0).map((c) => c.close().catch(() => undefined)));
};

export type ToolResult = { isError: boolean; body: Record<string, unknown>; text: string };

const textOf = (content: unknown): string => {
  if (!Array.isArray(content)) return "";
  const first: unknown = content[0];
  return typeof first === "object" && first !== null && "text" in first ? String(first.text) : "";
};

export const call = async (
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolResult> => {
  const res = await client.callTool({ name, arguments: args });
  const text = textOf(res.content);
  return { isError: res.isError === true, body: JSON.parse(text) as Record<string, unknown>, text };
};

export const toolNames = async (client: Client): Promise<string[]> =>
  (await client.listTools()).tools.map((t) => t.name).sort();

// Chuỗi con của kết quả không được chứa dữ liệu cá nhân (BR-06): khoá và dạng số điện thoại / email
const PII_KEYS = ["phone", "email", "tokenHash", "passwordHash", "sdt", "so_dien_thoai"];
export const piiProblems = (text: string): string[] => {
  const problems: string[] = [];
  for (const key of PII_KEYS) if (text.includes(`"${key}"`)) problems.push(`khoá ${key}`);
  if (/0\d{9}/.test(text)) problems.push("dạng số điện thoại");
  if (text.includes("@")) problems.push("ký tự @");
  return problems;
};

// ----- Thế giới test -----
export const mcpWorld = async () => {
  const tag = uid();
  const sport = await createSport({ name: `QA Pickleball ${tag}` });
  const A = await createVenue({ name: `QA Cụm A ${tag}`, openTime: "06:00", closeTime: "23:00" });
  const B = await createVenue({ name: `QA Cụm B ${tag}`, openTime: "06:00", closeTime: "23:00" });
  const A1 = await createCourt(A.id, sport.id, { name: "Sân 1", withPrices: false });
  const A2 = await createCourt(A.id, sport.id, { name: "Sân 2", withPrices: false });
  const B1 = await createCourt(B.id, sport.id, { name: "Sân 1", withPrices: false });
  const rules = [rule("06:00", "17:00", 120_000), rule("17:00", "23:00", 180_000)];
  for (const c of [A1, A2, B1]) await setRules(c.id, rules);

  const an = await createCustomer({ name: "Khách An", phone: "0901234567" });
  const binh = await createCustomer({ name: "Khách Bình", phone: "0907654321" });
  const nvA = await mkUser(Role.STAFF, "Nhân viên A", { phone: "0911111111" });
  const nvB = await mkUser(Role.STAFF, "Nhân viên B");
  const ql = await mkUser(Role.ADMIN, "Quản lý QA");
  await assign(nvA.user.id, [A.id]);
  await assign(nvB.user.id, [B.id]);
  return { tag, sport, A, B, A1, A2, B1, an, binh, nvA, nvB, ql };
};
export type McpWorld = Awaited<ReturnType<typeof mcpWorld>>;

// Token READ / READ_WRITE cho từng chủ (chèn thẳng DB)
export const tokensFor = async (userId: number) => ({
  read: (await insertToken(userId, { scope: McpTokenScope.READ })).token,
  write: (await insertToken(userId, { scope: McpTokenScope.READ_WRITE })).token,
});

export const bookRow = (userId: number, courtId: number, date: string, from: string, to: string) =>
  createBookingRow({ userId, courtId, startAt: vn(date, from), endAt: vn(date, to) });

export { mkTask, mkUser, assign };

// Ứng dụng nhỏ chỉ gắn một router (test limiter / demo với giá trị thật, không đụng app thật)
export const miniApp = (mountPath: string, router: import("express").RequestHandler) => {
  const mini = express();
  mini.set("trust proxy", env.TRUST_PROXY);
  mini.use(express.json({ limit: "100kb" }));
  mini.use(cookieParser());
  mini.use(mountPath, router);
  mini.use(notFoundHandler);
  mini.use(errorHandler);
  return mini;
};
