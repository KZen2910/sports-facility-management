import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { McpTokenScope, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  DAY,
  NOW,
  freezeNow,
  insertToken,
  listTools,
  mkUser,
  miniApp,
  setMcpEnabled,
} from "../../../test/mcpFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createToken } from "./mcpTokens.service";
import { createMcpTokensRouter } from "./mcpTokens.routes";
import { createMcpManageLimiter } from "./mcpTokens.rateLimit";

// TC-001..TC-004, 006..010, 013..018, 020..029: API token cá nhân (POST / GET / DELETE /api/me/mcp-tokens).
const BASE = "/api/me/mcp-tokens";
const SECRET = /^sfm_pat_[A-Za-z0-9_-]{43}$/;

type Who = Awaited<ReturnType<typeof mkUser>>;
const post = (who: Who | undefined, body: unknown) => {
  const req = request(app).post(BASE);
  return (who ? req.set("Cookie", who.cookie) : req).send(body as object);
};
const get = (who: Who | undefined) => {
  const req = request(app).get(BASE);
  return who ? req.set("Cookie", who.cookie) : req;
};
const del = (who: Who | undefined, id: number | string) => {
  const req = request(app).delete(`${BASE}/${id}`);
  return who ? req.set("Cookie", who.cookie) : req;
};
const rowsOf = (userId: number) =>
  prisma.mcpToken.findMany({ where: { userId }, orderBy: { id: "asc" } });

let an: Who;
let binh: Who;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  setMcpEnabled(true);
  an = await mkUser(Role.CUSTOMER, "Khách An");
  binh = await mkUser(Role.CUSTOMER, "Khách Bình");
});
afterEach(async () => {
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("tạo token (TC-001..TC-004, TC-006..TC-010)", () => {
  it("TC-001 201: secret đúng dạng, display, scope, hạn 30 ngày", async () => {
    const res = await post(an, { name: "Laptop công ty", scope: "READ", expiresInDays: 30 });
    expect(res.status).toBe(201);
    const { secret, token } = res.body.data;
    expect(secret).toMatch(SECRET);
    expect(secret).toHaveLength(51);
    expect(token.display).toBe(`sfm_pat_…${secret.slice(-4)}`);
    expect(token.scope).toBe("READ");
    expect(token.name).toBe("Laptop công ty");
    expect(token.status).toBe("ACTIVE");
    expect(token.lastUsedAt).toBeNull();
    expect(new Date(token.expiresAt).getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it("TC-002 chỉ { name }: mặc định READ, 30 ngày", async () => {
    const res = await post(an, { name: "Mặc định" });
    expect(res.status).toBe(201);
    expect(res.body.data.token.scope).toBe("READ");
    expect(new Date(res.body.data.token.expiresAt).getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it("TC-003 hạn đúng 90 và 30 ngày (giờ đóng băng)", async () => {
    const r90 = await post(an, { name: "A", expiresInDays: 90 });
    expect(new Date(r90.body.data.token.expiresAt).getTime()).toBe(NOW.getTime() + 90 * DAY);
    const r30 = await post(an, { name: "B", expiresInDays: 30 });
    expect(new Date(r30.body.data.token.expiresAt).getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it("TC-004 hạn sai (0, 7, 29, 31, 60, 89, 91, 365, '30', null, -30) → 400, không tạo dòng", async () => {
    for (const expiresInDays of [0, 7, 29, 31, 60, 89, 91, 365, "30", null, -30]) {
      const res = await post(an, { name: "x", expiresInDays });
      expect(res.status, JSON.stringify(expiresInDays)).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.body.error.details[0].message).toBe("Hạn chỉ chọn 30 hoặc 90 ngày");
    }
    expect(await rowsOf(an.user.id)).toHaveLength(0);
  });

  it("TC-006 DB chỉ lưu SHA-256, prefix, 4 ký tự cuối; không cột nào chứa secret", async () => {
    const res = await post(an, { name: "Lưu băm" });
    const secret: string = res.body.data.secret;
    const [row] = await rowsOf(an.user.id);
    expect(row?.tokenHash).toBe(createHash("sha256").update(secret).digest("hex"));
    expect(row?.tokenHash).toHaveLength(64);
    expect(row?.tokenPrefix).toBe("sfm_pat_");
    expect(row?.last4).toBe(secret.slice(-4));
    expect(JSON.stringify(row)).not.toContain(secret);
  });

  it("TC-007 secret chỉ có ở 201; GET và POST không có tokenHash", async () => {
    const created = await post(an, { name: "Một lần" });
    const secret: string = created.body.data.secret;
    expect(JSON.stringify(created.body.data.token)).not.toContain("tokenHash");
    for (let i = 0; i < 2; i++) {
      const res = await get(an);
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(secret);
      expect(text).not.toContain("tokenHash");
      expect(text).not.toContain("secret");
    }
  });

  it("TC-008 mọi response của 3 API có Cache-Control: no-store (kể cả 201, 204, 4xx)", async () => {
    const created = await post(an, { name: "No store" });
    expect(created.headers["cache-control"]).toBe("no-store");
    expect((await get(an)).headers["cache-control"]).toBe("no-store");
    expect((await post(an, { name: "" })).headers["cache-control"]).toBe("no-store");
    const id = created.body.data.token.id;
    expect((await del(an, id)).headers["cache-control"]).toBe("no-store");
    expect((await del(an, id)).headers["cache-control"]).toBe("no-store");
    expect((await get(undefined)).headers["cache-control"]).toBe("no-store");
  });

  it("TC-009 đã có 5 token còn hiệu lực → 422 MCP_TOKEN_LIMIT, vẫn 5 dòng", async () => {
    for (let i = 0; i < 5; i++) await insertToken(an.user.id);
    const res = await post(an, { name: "Thứ sáu" });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("MCP_TOKEN_LIMIT");
    expect(res.body.error.message).toBe(
      "Bạn đã có tối đa 5 token. Hãy thu hồi token không dùng trước khi tạo mới",
    );
    expect(await rowsOf(an.user.id)).toHaveLength(5);
  });

  it("TC-010 biên: token hết hạn / đã thu hồi không tính; thu hồi 1 trong 5 rồi tạo mới được", async () => {
    for (let i = 0; i < 4; i++) await insertToken(an.user.id);
    expect((await post(an, { name: "Thứ năm" })).status).toBe(201); // 4 → 5
    expect((await post(an, { name: "Thứ sáu" })).status).toBe(422);

    // (a) một token hết hạn đúng bây giờ + (b) một đã thu hồi: không tính vào 5
    const other = await mkUser(Role.CUSTOMER, "Khách Ba");
    for (let i = 0; i < 3; i++) await insertToken(other.user.id);
    await insertToken(other.user.id, { expiresAt: NOW });
    await insertToken(other.user.id, { revokedAt: NOW });
    expect((await post(other, { name: "Tạo được" })).status).toBe(201); // 3 hiệu lực → 4

    const rows = await rowsOf(an.user.id);
    const first = rows[0];
    expect(first).toBeDefined();
    expect((await del(an, first?.id ?? 0)).status).toBe(204);
    expect((await post(an, { name: "Sau thu hồi" })).status).toBe(201);
  });

  it("TC-013 giới hạn theo từng người: token của Bình không tính vào An", async () => {
    for (let i = 0; i < 5; i++) await insertToken(binh.user.id);
    expect((await post(an, { name: "An tạo" })).status).toBe(201);
    expect((await post(binh, { name: "Bình tạo" })).status).toBe(422);
  });

  it("TC-014 cả 3 vai trò tạo được READ và READ_WRITE (khách chọn READ_WRITE: API nhận)", async () => {
    const staff = await mkUser(Role.STAFF, "NV");
    const admin = await mkUser(Role.ADMIN, "QL");
    for (const who of [an, staff, admin]) {
      for (const scope of ["READ", "READ_WRITE"]) {
        const res = await post(who, { name: `${scope}`, scope });
        expect(res.status).toBe(201);
        expect(res.body.data.token.scope).toBe(scope);
      }
    }
  });

  it("TC-015 không đăng nhập: GET, POST, DELETE → 401 UNAUTHORIZED", async () => {
    for (const res of [
      await get(undefined),
      await post(undefined, { name: "x" }),
      await del(undefined, 1),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
      expect(JSON.stringify(res.body)).not.toContain("sfm_pat_");
    }
  });

  it("TC-020 trường lạ userId / tokenHash → 400, không tạo token cho người khác", async () => {
    const r1 = await post(an, { name: "x", userId: binh.user.id });
    const r2 = await post(an, { name: "x", tokenHash: "a".repeat(64) });
    expect(r1.status).toBe(400);
    expect(r2.status).toBe(400);
    expect(await rowsOf(binh.user.id)).toHaveLength(0);
    expect(await rowsOf(an.user.id)).toHaveLength(0);
  });
});

describe("demo, công tắc, giới hạn (TC-016..TC-018)", () => {
  it("TC-016 / TC-017 tài khoản demo → 403 DEMO_ACCOUNT_READONLY (trước validate), không tạo dòng", async () => {
    const demo = await mkUser(Role.CUSTOMER, "Demo");
    const mini = miniApp(BASE, createMcpTokensRouter({ demoReadonlyEmails: [demo.user.email] }));
    const ok = await request(mini).post(BASE).set("Cookie", demo.cookie).send({ name: "Thử" });
    expect(ok.status).toBe(403);
    expect(ok.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    expect(ok.body.error.message).toBe(
      "Tài khoản demo không tạo được token. Hãy chạy dự án trên máy theo README để thử MCP",
    );
    const bad = await request(mini).post(BASE).set("Cookie", demo.cookie).send({ name: "" });
    expect(bad.status).toBe(403);
    expect(await rowsOf(demo.user.id)).toHaveLength(0);
    // người không phải demo, và danh sách demo rỗng → tạo được
    const emptyList = miniApp(BASE, createMcpTokensRouter({ demoReadonlyEmails: [] }));
    expect(
      (await request(emptyList).post(BASE).set("Cookie", demo.cookie).send({ name: "Được" }))
        .status,
    ).toBe(201);
    expect((await post(an, { name: "Bình thường" })).status).toBe(201);
  });

  it("TC-018 MCP_ENABLED=false: POST 503 MCP_DISABLED (không tạo dòng), GET 200 với meta.enabled=false", async () => {
    setMcpEnabled(false);
    const res = await post(an, { name: "Tắt" });
    expect(res.status).toBe(503);
    expect(res.body.error).toMatchObject({
      code: "MCP_DISABLED",
      message: "Kết nối ứng dụng AI đang tạm tắt",
    });
    expect(await rowsOf(an.user.id)).toHaveLength(0);
    const list = await get(an);
    expect(list.status).toBe(200);
    expect(list.body.meta).toEqual({ enabled: false, maxActive: 5 });
    setMcpEnabled(true);
    expect((await get(an)).body.meta.enabled).toBe(true);
  });
});

describe("phiên cũ khi tạo token (TC-204)", () => {
  const body = { name: "Phiên cũ", scope: McpTokenScope.READ, expiresInDays: 30 as const };

  it("TC-204 token_version lệch hoặc tài khoản ngừng ngay lúc khoá → SESSION_EXPIRED, không tạo dòng", async () => {
    // Phiên (req.user) mang tokenVersion cũ: người dùng đã đổi mật khẩu ở nơi khác sau requireAuth
    const stale = { tokenVersion: -1, enabled: true };
    await expect(createToken(an.user.id, body, stale)).rejects.toMatchObject({
      status: 401,
      code: "SESSION_EXPIRED",
    });
    expect(await rowsOf(an.user.id)).toHaveLength(0);

    const current = await prisma.user.findUniqueOrThrow({ where: { id: binh.user.id } });
    const session = { tokenVersion: current.tokenVersion, enabled: true };
    await prisma.user.update({ where: { id: binh.user.id }, data: { isActive: false } });
    await expect(createToken(binh.user.id, body, session)).rejects.toMatchObject({
      code: "SESSION_EXPIRED",
    });
    expect(await rowsOf(binh.user.id)).toHaveLength(0);

    await prisma.user.update({ where: { id: binh.user.id }, data: { isActive: true } });
    const ok = await createToken(binh.user.id, body, session);
    expect(ok.secret).toMatch(SECRET);
  });
});

describe("danh sách và thu hồi (TC-021..TC-029)", () => {
  it("TC-021 GET: đủ trường, mới nhất trước, meta; lastUsedAt null khi chưa dùng", async () => {
    const t1 = await insertToken(an.user.id, {
      createdAt: new Date(NOW.getTime() - 3 * DAY),
      name: "Cũ",
    });
    const t2 = await insertToken(an.user.id, {
      createdAt: new Date(NOW.getTime() - DAY),
      name: "Giữa",
    });
    await insertToken(an.user.id, { createdAt: NOW, name: "Mới", lastUsedAt: NOW });
    const res = await get(an);
    expect(res.status).toBe(200);
    const tokens = res.body.data.tokens;
    expect(tokens.map((t: { name: string }) => t.name)).toEqual(["Mới", "Giữa", "Cũ"]);
    expect(Object.keys(tokens[0]).sort()).toEqual(
      ["createdAt", "display", "expiresAt", "id", "lastUsedAt", "name", "scope", "status"].sort(),
    );
    expect(tokens[1].lastUsedAt).toBeNull();
    expect(tokens[0].lastUsedAt).toBe(NOW.toISOString());
    expect(res.body.meta).toEqual({ enabled: true, maxActive: 5 });
    expect(tokens.map((t: { id: number }) => t.id)).not.toContain(0);
    expect(
      [t1.row.id, t2.row.id].every((id) => tokens.some((t: { id: number }) => t.id === id)),
    ).toBe(true);
  });

  it("TC-022 IDOR: An chỉ thấy token của An", async () => {
    await insertToken(an.user.id, { name: "của An" });
    const b = await insertToken(binh.user.id, { name: "của Bình" });
    const res = await get(an);
    expect(res.body.data.tokens).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toContain(
      b.token.slice(-4) === "" ? "x" : `…${b.token.slice(-4)}`,
    );
    expect(res.body.data.tokens[0].id).not.toBe(b.row.id);
  });

  it("TC-023 biên 30 ngày: hết hạn 29 ngày hiện EXPIRED; 30 và 31 ngày, đã thu hồi → ẩn", async () => {
    await insertToken(an.user.id, { name: "hh29", expiresAt: new Date(NOW.getTime() - 29 * DAY) });
    await insertToken(an.user.id, { name: "hh30", expiresAt: new Date(NOW.getTime() - 30 * DAY) });
    await insertToken(an.user.id, { name: "hh31", expiresAt: new Date(NOW.getTime() - 31 * DAY) });
    await insertToken(an.user.id, { name: "thuhoi", revokedAt: NOW });
    const tokens = (await get(an)).body.data.tokens as Array<{ name: string; status: string }>;
    expect(tokens.map((t) => t.name)).toEqual(["hh29"]);
    expect(tokens[0]?.status).toBe("EXPIRED");
  });

  it("TC-024 DELETE token của mình: 204, revokedAt có giá trị, ẩn khỏi danh sách, token khác không đổi", async () => {
    const a = await insertToken(an.user.id);
    const b = await insertToken(an.user.id);
    const res = await del(an, a.row.id);
    expect(res.status).toBe(204);
    const [ra, rb] = await Promise.all([
      prisma.mcpToken.findUnique({ where: { id: a.row.id } }),
      prisma.mcpToken.findUnique({ where: { id: b.row.id } }),
    ]);
    expect(ra?.revokedAt).not.toBeNull();
    expect(rb?.revokedAt).toBeNull();
    const ids = ((await get(an)).body.data.tokens as Array<{ id: number }>).map((t) => t.id);
    expect(ids).toEqual([b.row.id]);
  });

  it("TC-025 IDOR: token người khác / không tồn tại / đã thu hồi → cùng 404 MCP_TOKEN_NOT_FOUND", async () => {
    const mine = await insertToken(an.user.id, { revokedAt: NOW });
    const theirs = await insertToken(binh.user.id);
    const bodies = [];
    for (const id of [theirs.row.id, 999_999, mine.row.id]) {
      const res = await del(an, id);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("MCP_TOKEN_NOT_FOUND");
      expect(res.body.error.message).toBe("Không tìm thấy token");
      bodies.push(JSON.stringify(res.body));
    }
    expect(new Set(bodies).size).toBe(1);
    const still = await prisma.mcpToken.findUnique({ where: { id: theirs.row.id } });
    expect(still?.revokedAt).toBeNull();
  });

  it("TC-026 id sai (abc, 0, -1, 1.5) → 400 BAD_REQUEST", async () => {
    for (const id of ["abc", "0", "-1", "1.5"]) {
      const res = await del(an, id);
      expect(res.status, id).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
  });

  it("TC-027 thu hồi token đã hết hạn (còn hiện trong danh sách): 204 và ẩn", async () => {
    const old = await insertToken(an.user.id, { expiresAt: new Date(NOW.getTime() - DAY) });
    expect(((await get(an)).body.data.tokens as unknown[]).length).toBe(1);
    expect((await del(an, old.row.id)).status).toBe(204);
    expect(((await get(an)).body.data.tokens as unknown[]).length).toBe(0);
  });

  it("TC-028 không có API sửa: PATCH / PUT → 404, scope và hạn không đổi", async () => {
    const t = await insertToken(an.user.id, { scope: McpTokenScope.READ });
    for (const method of ["patch", "put"] as const) {
      const res = await request(app)
        [method](`${BASE}/${t.row.id}`)
        .set("Cookie", an.cookie)
        .send({ scope: "READ_WRITE", expiresAt: new Date(NOW.getTime() + 999 * DAY) });
      expect(res.status).toBe(404);
    }
    const row = await prisma.mcpToken.findUnique({ where: { id: t.row.id } });
    expect(row?.scope).toBe("READ");
    expect(row?.expiresAt.getTime()).toBe(t.row.expiresAt.getTime());
  });

  it("TC-029 thu hồi có hiệu lực ngay ở request /api/mcp kế tiếp", async () => {
    const created = await post(an, { name: "Sẽ thu hồi" });
    const secret: string = created.body.data.secret;
    expect((await listTools(secret)).status).toBe(200);
    expect((await del(an, created.body.data.token.id)).status).toBe(204);
    const after = await listTools(secret);
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe("MCP_TOKEN_INVALID");
  });
});

describe("limiter 10 / giờ (TC-019)", () => {
  it("TC-019 hỗn hợp POST + DELETE chung bộ đếm: thứ 11 → 429; người khác không ảnh hưởng; sau 1 giờ được lại", async () => {
    const mini = miniApp(BASE, createMcpTokensRouter({ limiter: createMcpManageLimiter(10) }));
    const send = (who: Who, n: number) =>
      n % 2 === 0
        ? request(mini)
            .post(BASE)
            .set("Cookie", who.cookie)
            .send({ name: `t${n}` })
        : request(mini).delete(`${BASE}/999999`).set("Cookie", who.cookie);
    for (let n = 0; n < 10; n++) {
      const res = await send(an, n);
      expect([201, 404]).toContain(res.status);
    }
    const eleventh = await send(an, 10);
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect((await send(binh, 0)).status).toBe(201);
    vi.setSystemTime(new Date(NOW.getTime() + 61 * 60_000));
    expect((await send(an, 1)).status).toBe(404); // limiter đã reset (không còn 429)
  });
});

void env;
