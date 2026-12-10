import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  ACCEPT,
  NOW,
  freezeNow,
  insertToken,
  listTools,
  mkUser,
  newTokenString,
  rpc,
  setMcpEnabled,
} from "../../../test/mcpFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

const INIT = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "qa", version: "1" },
  },
};
const names = (res: { body: { result?: { tools: Array<{ name: string }> } } }) =>
  (res.body.result?.tools ?? []).map((t) => t.name).sort();

let customer: Awaited<ReturnType<typeof mkUser>>;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  setMcpEnabled(true);
  customer = await mkUser(Role.CUSTOMER, "Khách An");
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

const fresh = async (userId = customer.user.id, opts: Parameters<typeof insertToken>[1] = {}) =>
  (await insertToken(userId, opts)).token;

describe("initialize và không trạng thái (TC-040, TC-041)", () => {
  it("TC-040 200 JSON (không SSE), serverInfo, tools, instructions, không Mcp-Session-Id", async () => {
    const res = await rpc(await fresh(), INIT);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.headers["mcp-session-id"]).toBeUndefined();
    expect(res.body.result.serverInfo.name).toBe("san-the-thao");
    expect(res.body.result.capabilities.tools).toBeDefined();
    expect(res.body.result.instructions).toMatch(/Việt Nam/);
  });

  it("TC-041 tools/list không cần initialize, hai lần như nhau", async () => {
    const token = await fresh();
    const a = await listTools(token);
    const b = await listTools(token);
    expect(a.status).toBe(200);
    expect(names(b)).toEqual(names(a));
    expect(names(a).length).toBeGreaterThan(0);
  });
});

describe("token sai (TC-042..TC-050, TC-200)", () => {
  const BODY401 = "Token không hợp lệ hoặc đã hết hạn. Hãy tạo token mới trong Tài khoản";

  it("TC-042 thiếu header → 401 MCP_TOKEN_INVALID + WWW-Authenticate", async () => {
    const res = await rpc(undefined);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: "MCP_TOKEN_INVALID", message: BODY401 });
    expect(res.headers["www-authenticate"]).toBe('Bearer error="invalid_token"');
  });

  it("TC-043 header sai dạng: cùng 401, không truy vấn DB", async () => {
    const spy = vi.spyOn(prisma.mcpToken, "findUnique");
    const tok = newTokenString();
    const body = tok.slice("sfm_pat_".length);
    const cases = [
      `Basic ${tok}`,
      "Bearer ",
      "Bearer",
      `Bearer  ${tok}`,
      body,
      `Bearer ${body}`,
      `Bearer sfm_pat_${body.slice(0, 42)}`,
      `Bearer ${tok}x`,
      `Bearer sfm_pat_${body.slice(0, 40)}+/a`,
      `Bearer sfm_pat_${body.slice(0, 40)} ab`,
    ];
    const seen = new Set<string>();
    for (const h of cases) {
      const res = await request(app)
        .post("/api/mcp")
        .set("Accept", ACCEPT)
        .set("Authorization", h)
        .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
      expect(res.status, h).toBe(401);
      seen.add(res.text);
    }
    // hai header Authorization
    const dup = await request(app)
      .post("/api/mcp")
      .set("Accept", ACCEPT)
      .set("Content-Type", "application/json")
      .set("Authorization", [`Bearer ${tok}`, `Bearer ${tok}`] as unknown as string)
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(dup.status).toBe(401);
    seen.add(dup.text);
    expect(seen.size).toBe(1);
    expect(spy).not.toHaveBeenCalled();
  });

  it("TC-200 scheme không phân biệt hoa thường; token và tiền tố thì có", async () => {
    const { token, row } = await insertToken(customer.user.id);
    for (const scheme of ["bearer", "BEARER", "BeArEr"]) {
      const res = await rpc(undefined, INIT, { Authorization: `${scheme} ${token}` });
      expect(res.status, scheme).toBe(200);
    }
    // lastUsedAt ghi nền (không chặn request): chờ tới khi thấy
    await vi.waitFor(async () => {
      expect(
        (await prisma.mcpToken.findUnique({ where: { id: row.id } }))?.lastUsedAt,
      ).not.toBeNull();
    });
    // vị trí chữ cái đầu tiên sau tiền tố (chữ số, '-', '_' đổi hoa thường không khác gì)
    const i = token.slice(8).search(/[A-Za-z]/) + 8;
    const ch = token[i] as string;
    const flipped = `${token.slice(0, i)}${ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()}${token.slice(i + 1)}`;
    for (const bad of [flipped, `SFM_PAT_${token.slice(8)}`]) {
      const res = await rpc(undefined, INIT, { Authorization: `Bearer ${bad}` });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("MCP_TOKEN_INVALID");
    }
  });

  it("TC-044 đúng dạng nhưng không có trong DB → 401", async () => {
    expect((await listTools(newTokenString())).status).toBe(401);
  });

  it("TC-045 biên hết hạn: T-1ms 200, T và T+1ms 401", async () => {
    const t = new Date(NOW.getTime() + 60_000);
    const token = await fresh(customer.user.id, { expiresAt: t });
    vi.setSystemTime(new Date(t.getTime() - 1));
    expect((await listTools(token)).status).toBe(200);
    vi.setSystemTime(t);
    expect((await listTools(token)).status).toBe(401);
    vi.setSystemTime(new Date(t.getTime() + 1));
    expect((await listTools(token)).status).toBe(401);
  });

  it("TC-046 / TC-047 thu hồi, hết hạn, ngừng, thiếu, sai dạng, không tồn tại: response giống từng byte", async () => {
    const revoked = await fresh(customer.user.id, { revokedAt: NOW });
    const expired = await fresh(customer.user.id, { expiresAt: new Date(NOW.getTime() - 1) });
    const off = await mkUser(Role.CUSTOMER, "Ngừng");
    const offTok = await fresh(off.user.id);
    await prisma.user.update({ where: { id: off.user.id }, data: { isActive: false } });
    const results = [
      await rpc(undefined),
      await rpc("abc"),
      await listTools(newTokenString()),
      await listTools(expired),
      await listTools(revoked),
      await listTools(offTok),
    ];
    for (const r of results) expect(r.status).toBe(401);
    expect(new Set(results.map((r) => r.text)).size).toBe(1);
    expect(new Set(results.map((r) => r.headers["www-authenticate"])).size).toBe(1);
  });

  it("TC-048 token ở query hoặc body, không header → 401", async () => {
    const token = await fresh();
    const q = await request(app)
      .post(`/api/mcp?token=${token}`)
      .set("Accept", ACCEPT)
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const b = await request(app)
      .post("/api/mcp")
      .set("Accept", ACCEPT)
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list", token });
    expect([q.status, b.status]).toEqual([401, 401]);
  });

  it("TC-049 / TC-050 cookie phiên bị bỏ qua; có cả cookie Quản lý và Bearer của An → là An", async () => {
    const admin = await mkUser(Role.ADMIN, "QL");
    const noBearer = await request(app)
      .post("/api/mcp")
      .set("Accept", ACCEPT)
      .set("Cookie", admin.cookie)
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(noBearer.status).toBe(401);
    const both = await rpc(await fresh(), undefined, { Cookie: admin.cookie });
    expect(both.status).toBe(200);
    expect(names(both)).not.toContain("tao_viec");
    expect(names(both)).not.toContain("lich_tong");
  });
});

describe("vòng đời tài khoản (TC-035, TC-037, TC-039)", () => {
  it("TC-035 ngừng hoạt động → 401 giống token sai, revokedAt vẫn null; mở lại → dùng được", async () => {
    const { token, row } = await insertToken(customer.user.id);
    await prisma.user.update({ where: { id: customer.user.id }, data: { isActive: false } });
    const off = await listTools(token);
    const wrong = await listTools(newTokenString());
    expect(off.status).toBe(401);
    expect(off.text).toBe(wrong.text);
    expect((await prisma.mcpToken.findUnique({ where: { id: row.id } }))?.revokedAt).toBeNull();
    await prisma.user.update({ where: { id: customer.user.id }, data: { isActive: true } });
    expect((await listTools(token)).status).toBe(200);
  });

  it("TC-037 đăng xuất web (tokenVersion tăng) không ảnh hưởng token MCP", async () => {
    const token = await fresh();
    await prisma.user.update({
      where: { id: customer.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    expect((await listTools(token)).status).toBe(200);
  });

  it("TC-039 xoá user → token biến theo (cascade), /api/mcp 401", async () => {
    const { token } = await insertToken(customer.user.id);
    await prisma.user.delete({ where: { id: customer.user.id } });
    expect(await prisma.mcpToken.count({ where: { userId: customer.user.id } })).toBe(0);
    expect((await listTools(token)).status).toBe(401);
  });
});

describe("lastUsedAt (TC-058, TC-059)", () => {
  it("TC-058 tối đa 1 lần ghi mỗi phút", async () => {
    const { token, row } = await insertToken(customer.user.id);
    const used = async () =>
      (await prisma.mcpToken.findUnique({ where: { id: row.id } }))?.lastUsedAt;
    // lastUsedAt ghi nền (không chặn request): chờ tới khi thấy giá trị mong đợi
    const expectUsed = (ms: number) =>
      vi.waitFor(async () => {
        expect((await used())?.getTime()).toBe(ms);
      });
    await listTools(token);
    await expectUsed(NOW.getTime());
    vi.setSystemTime(new Date(NOW.getTime() + 30_000));
    await listTools(token);
    await expectUsed(NOW.getTime());
    vi.setSystemTime(new Date(NOW.getTime() + 61_000));
    await listTools(token);
    await expectUsed(NOW.getTime() + 61_000);
  });

  it("TC-059 401 không cập nhật; lỗi ghi lastUsedAt không làm hỏng response", async () => {
    const { token, row } = await insertToken(customer.user.id);
    const bad = await listTools(newTokenString());
    expect(bad.status).toBe(401);
    expect((await prisma.mcpToken.findUnique({ where: { id: row.id } }))?.lastUsedAt).toBeNull();
    vi.spyOn(prisma.mcpToken, "updateMany").mockRejectedValue(new Error("db down"));
    const ok = await listTools(token);
    expect(ok.status).toBe(200);
  });
});
