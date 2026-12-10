import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  ACCEPT,
  freezeNow,
  insertToken,
  listTools,
  mkUser,
  newTokenString,
  rpc,
  setMcpEnabled,
} from "../../../test/mcpFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

let token: string;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  setMcpEnabled(true);
  const u = await mkUser(Role.CUSTOMER, "Khách An");
  token = (await insertToken(u.user.id)).token;
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const EVIL = "https://evil.example";

describe("Origin (TC-051..TC-053)", () => {
  it("TC-051 Origin lạ / null / khác port / dấu / cuối → 403, không truy vấn token", async () => {
    const spy = vi.spyOn(prisma.mcpToken, "findUnique");
    const allowed = env.allowedOrigins[0] ?? "http://localhost:3000";
    const url = new URL(allowed);
    const otherPort = `${url.protocol}//${url.hostname}:${Number(url.port || 80) + 1}`;
    for (const origin of [EVIL, "null", otherPort, `${allowed}/`]) {
      const res = await rpc(token, undefined, { Origin: origin });
      expect(res.status, origin).toBe(403);
      expect(res.body.error).toMatchObject({
        code: "FORBIDDEN_ORIGIN",
        message: "Nguồn gọi không được phép",
      });
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("TC-052 Origin được phép và không có Origin → 200", async () => {
    const allowed = env.allowedOrigins[0] ?? "http://localhost:3000";
    expect((await rpc(token, undefined, { Origin: allowed })).status).toBe(200);
    expect((await listTools(token)).status).toBe(200);
  });

  it("TC-053 Origin lạ + token sai → 403, không tính vào bộ đếm token sai", async () => {
    const res = await rpc(newTokenString(), undefined, { Origin: EVIL });
    expect(res.status).toBe(403);
    expect(res.headers["ratelimit-remaining"]).toBeUndefined();
  });
});

describe("công tắc và phương thức (TC-054, TC-055)", () => {
  it("TC-054 MCP_ENABLED=false → 503 cho token đúng, không token, Origin lạ", async () => {
    setMcpEnabled(false);
    for (const res of [
      await listTools(token),
      await rpc(undefined),
      await rpc(token, undefined, { Origin: EVIL }),
    ]) {
      expect(res.status).toBe(503);
      expect(res.body.error).toMatchObject({
        code: "MCP_DISABLED",
        message: "Kết nối ứng dụng AI đang tạm tắt",
      });
    }
  });

  it("TC-055 GET / DELETE → 405 Allow: POST (mọi loại token, 11 lần); tắt → 503; Origin lạ → 403", async () => {
    const send = (method: "get" | "delete", auth?: string, origin?: string) => {
      let req = request(app)[method]("/api/mcp");
      if (auth) req = req.set("Authorization", `Bearer ${auth}`);
      if (origin) req = req.set("Origin", origin);
      return req;
    };
    for (const method of ["get", "delete"] as const) {
      for (const auth of [token, undefined, newTokenString()]) {
        const res = await send(method, auth);
        expect(res.status).toBe(405);
        expect(res.body.error.code).toBe("METHOD_NOT_ALLOWED");
        expect(res.headers.allow).toBe("POST");
        expect(res.headers["content-type"]).not.toMatch(/event-stream/);
      }
    }
    for (let i = 0; i < 11; i++) expect((await send("get")).status).toBe(405);
    expect((await send("get", undefined, EVIL)).status).toBe(403);
    setMcpEnabled(false);
    expect((await send("get")).status).toBe(503);
  });
});

describe("đầu vào hỏng và header (TC-056, TC-057)", () => {
  it("TC-056 JSON hỏng, thiếu Accept, thiếu method → lỗi, không lộ token / stack", async () => {
    const broken = await request(app)
      .post("/api/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", ACCEPT)
      .set("Content-Type", "application/json")
      .send("{not json");
    const noAccept = await request(app)
      .post("/api/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const noMethod = await rpc(token, { jsonrpc: "2.0", id: 1 });
    expect(broken.status).toBe(400);
    expect(noAccept.status).toBe(406);
    expect(noMethod.status).toBeGreaterThanOrEqual(400);
    for (const r of [broken, noAccept, noMethod]) {
      expect(r.text).not.toContain(token);
      expect(r.text).not.toMatch(/\s+at\s+\S+\s+\(/);
    }
  });

  it("TC-057 mọi response có Cache-Control: no-store", async () => {
    const all = [
      await listTools(token),
      await rpc(undefined),
      await rpc(token, undefined, { Origin: EVIL }),
      await request(app).get("/api/mcp"),
    ];
    setMcpEnabled(false);
    all.push(await listTools(token));
    for (const r of all) expect(r.headers["cache-control"]).toBe("no-store");
  });

  it("TC-202 JSON-RPC batch (mảng) → 400 lỗi JSON-RPC -32600, không xử lý message nào; không token vẫn 401", async () => {
    const call = { jsonrpc: "2.0", method: "tools/call", params: { name: "chinh_sach" } };
    const batch = [
      { ...call, id: 1 },
      { ...call, id: 2 },
    ];
    const res = await rpc(token, batch);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      jsonrpc: "2.0",
      error: { code: -32600, message: expect.any(String) },
      id: null,
    });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect((await rpc(token, [])).status).toBe(400);
    expect((await rpc(undefined, batch)).status).toBe(401);
    // Message đơn lẻ vẫn chạy bình thường
    expect((await listTools(token)).status).toBe(200);
  });
});
