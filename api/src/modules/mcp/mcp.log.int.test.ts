import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { captureLogs, type LogCapture } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupTasksWorld } from "../../../test/taskFixtures";
import {
  TODAY,
  bookRow,
  call,
  closeClients,
  connect,
  freezeNow,
  insertToken,
  listTools,
  mcpWorld,
  newTokenString,
  setMcpEnabled,
  stopServer,
  tokensFor,
  type McpWorld,
} from "../../../test/mcpFixtures";
import { findMcpTool } from "../ai/tools/mcp-registry";

// TC-151..TC-153: log chỉ có siêu dữ liệu; không token, hash, tham số hay dữ liệu trả về.
let w: McpWorld;
let logs: LogCapture;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
});
beforeEach(async () => {
  freezeNow();
  setMcpEnabled(true);
  w = await mcpWorld();
  logs = captureLogs();
});
afterEach(async () => {
  logs.stop();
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

describe("log MCP", () => {
  it("TC-151 đúng 1 dòng mcp.call mỗi tools/call, không lộ tiêu đề, tên khách, tham số, kết quả", async () => {
    const khach = await createCustomer({ name: "Nguyễn Văn Thử" });
    await bookRow(khach.user.id, w.A1.id, TODAY, "18:00", "19:00");
    const t = await tokensFor(w.ql.user.id);
    const client = await connect(t.write);
    const created = await call(client, "tao_viec", { tieu_de: "BI-MAT-12345" });
    expect(created.isError).toBe(false);
    const cal = await call(client, "lich_tong", { tu_ngay: TODAY });
    expect(cal.text).toContain("Nguyễn Văn Thử");

    const calls = logs
      .entries()
      .filter((e) => (e as Record<string, unknown>)["event"] === "mcp.call");
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      const e = c as Record<string, unknown>;
      expect(Object.keys(e)).toEqual(
        expect.arrayContaining(["tokenId", "userId", "role", "tool", "outcome", "ms"]),
      );
      expect(typeof e["tokenId"]).toBe("number");
    }
    const all = logs.lines.join("\n");
    for (const secret of ["BI-MAT-12345", "Nguyễn Văn Thử", "tieu_de", "tu_ngay", "arguments"]) {
      expect(all).not.toContain(secret);
    }
  });

  it("TC-152 token đúng / sai / hết hạn và tạo token: không có token, hash hay authorization trong log", async () => {
    const good = await insertToken(w.an.user.id);
    const expired = await insertToken(w.an.user.id, { expiresAt: new Date(Date.now() - 1000) });
    const bad = newTokenString();
    await listTools(good.token);
    await listTools(bad);
    await listTools(expired.token);
    const created = await request(app)
      .post("/api/me/mcp-tokens")
      .set("Cookie", w.an.cookie)
      .send({ name: "log" });
    const secret: string = created.body.data.secret;
    const all = logs.lines.join("\n");
    for (const tok of [good.token, bad, expired.token, secret]) {
      expect(all).not.toContain(tok);
      expect(all).not.toContain(createHash("sha256").update(tok).digest("hex"));
      expect(all).not.toContain(tok.slice("sfm_pat_".length));
    }
    expect(all.toLowerCase()).not.toMatch(/bearer\s+sfm/);
    expect(all).not.toContain("sfm_pat_");
  });

  it("TC-153 lỗi bất ngờ trong tool: log không chứa token, tham số, dữ liệu", async () => {
    const tool = findMcpTool("viec_cua_toi");
    if (!tool) throw new Error("viec_cua_toi");
    vi.spyOn(tool, "execute").mockRejectedValue(new Error("lỗi nội bộ BI-MAT-999"));
    const { read } = await tokensFor(w.nvA.user.id);
    const client = await connect(read);
    const r = await call(client, "viec_cua_toi", {});
    expect(r.isError).toBe(true);
    const all = logs.lines.join("\n");
    expect(all).not.toContain(read);
    expect(all).not.toContain("BI-MAT-999");
    const rows = logs
      .entries()
      .filter((e) => (e as Record<string, unknown>)["event"] === "mcp.call");
    expect(rows).toHaveLength(1);
    expect((rows[0] as Record<string, unknown>)["outcome"]).toBe("LOI_TAM_THOI");
  });
});
