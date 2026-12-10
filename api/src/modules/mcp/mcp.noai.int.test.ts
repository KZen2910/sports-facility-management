import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupTasksWorld } from "../../../test/taskFixtures";
import {
  call,
  closeClients,
  connect,
  freezeNow,
  mcpWorld,
  setMcpEnabled,
  stopServer,
  tokensFor,
  type McpWorld,
} from "../../../test/mcpFixtures";

// TC-139: MCP chạy khi AI tắt, không đụng bộ đếm AI, không gọi mạng ra ngoài.
let w: McpWorld;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
});
beforeEach(async () => {
  freezeNow();
  setMcpEnabled(true);
  w = await mcpWorld();
});
afterEach(async () => {
  await closeClients();
  vi.restoreAllMocks();
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupTasksWorld();
});
afterAll(async () => {
  await stopServer();
  await prisma.$disconnect();
});

describe("MCP độc lập với AI bước 24", () => {
  it("TC-139 AI_ENABLED=false: 100 request MCP chạy, AiUsageDay không đổi, không gọi fetch", async () => {
    expect(env.AI_ENABLED).toBe(false);
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    const client = await connect((await tokensFor(w.an.user.id)).read);
    const before = await prisma.aiUsageDay.count();
    const messagesBefore = await prisma.chatMessage.count();
    const realFetch = globalThis.fetch;
    const spy = vi.fn((...args: Parameters<typeof fetch>) => realFetch(...args));
    // Client SDK của test cũng dùng fetch tới 127.0.0.1: chỉ đếm lời gọi ra ngoài máy
    vi.stubGlobal("fetch", spy);
    for (let i = 0; i < 100; i++) {
      const r = await call(client, "chinh_sach", { chu_de: "huy_don" });
      expect(r.isError).toBe(false);
    }
    vi.unstubAllGlobals();
    const outside = spy.mock.calls.filter(([input]) => {
      const url = String(input instanceof Request ? input.url : input);
      return !/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url);
    });
    expect(outside).toEqual([]);
    expect(await prisma.aiUsageDay.count()).toBe(before);
    expect(await prisma.chatMessage.count()).toBe(messagesBefore);
  }, 60_000);
});
