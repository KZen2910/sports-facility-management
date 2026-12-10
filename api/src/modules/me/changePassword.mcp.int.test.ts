import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase, TEST_PASSWORD } from "../../../test/db";
import { createCustomer } from "../../../test/bookingFixtures";
import { freezeNow, insertToken, listTools, setMcpEnabled } from "../../../test/mcpFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import * as tokens from "../mcp/mcpTokens.service";

// TC-030..TC-033: đổi mật khẩu thu hồi mọi token MCP của chính người đó (BR-04), cùng một transaction.
const NEW_PASSWORD = "matkhau-moi-9";
const change = (cookie: string, body: Record<string, unknown>) =>
  request(app).post("/api/me/password").set("Cookie", cookie).send(body);
const okBody = {
  currentPassword: TEST_PASSWORD,
  newPassword: NEW_PASSWORD,
  confirmPassword: NEW_PASSWORD,
};
const revokedOf = async (userId: number) =>
  (await prisma.mcpToken.findMany({ where: { userId } })).map((t) => t.revokedAt !== null);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(() => {
  freezeNow();
  setMcpEnabled(true);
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

describe("đổi mật khẩu và token MCP", () => {
  it("TC-030 thu hồi mọi token của An (cả token hết hạn), không đụng Bình; /api/mcp 401 ngay", async () => {
    const an = await createCustomer({ name: "An" });
    const binh = await createCustomer({ name: "Bình" });
    const live = await insertToken(an.user.id);
    await insertToken(an.user.id);
    await insertToken(an.user.id, { expiresAt: new Date(Date.now() - 1000) });
    const bToken = await insertToken(binh.user.id);
    expect((await listTools(live.token)).status).toBe(200);
    const res = await change(an.cookie, okBody);
    expect(res.status).toBe(204);
    expect((await revokedOf(an.user.id)).every(Boolean)).toBe(true);
    expect(await revokedOf(binh.user.id)).toEqual([false]);
    expect((await listTools(live.token)).status).toBe(401);
    expect((await listTools(bToken.token)).status).toBe(200);
  });

  it("TC-031 sai mật khẩu hiện tại / mật khẩu mới yếu: không token nào bị thu hồi", async () => {
    const an = await createCustomer({ name: "An" });
    await insertToken(an.user.id);
    const wrong = await change(an.cookie, { ...okBody, currentPassword: "sai-mat-khau-1" });
    expect(wrong.status).toBe(422);
    const weak = await change(an.cookie, { ...okBody, newPassword: "abc", confirmPassword: "abc" });
    expect(weak.status).toBe(400);
    expect(await revokedOf(an.user.id)).toEqual([false]);
  });

  it("TC-032 bước thu hồi lỗi → rollback: mật khẩu và tokenVersion không đổi, token còn dùng được", async () => {
    const an = await createCustomer({ name: "An" });
    const live = await insertToken(an.user.id);
    const before = await prisma.user.findUnique({ where: { id: an.user.id } });
    vi.spyOn(tokens, "revokeAllTokens").mockRejectedValue(new Error("boom"));
    const res = await change(an.cookie, okBody);
    expect(res.status).toBe(500);
    const after = await prisma.user.findUnique({ where: { id: an.user.id } });
    expect(after?.passwordHash).toBe(before?.passwordHash);
    expect(after?.tokenVersion).toBe(before?.tokenVersion);
    vi.restoreAllMocks();
    expect((await listTools(live.token)).status).toBe(200);
  });

  it("TC-033 đổi mật khẩu song song với tạo token (×20): không token tạo trước còn sống", async () => {
    for (let i = 0; i < 20; i++) {
      const u = await createCustomer({ name: `An ${i}` });
      const create = request(app)
        .post("/api/me/mcp-tokens")
        .set("Cookie", u.cookie)
        .send({ name: "đua" });
      const [pw, mk] = await Promise.all([change(u.cookie, okBody), create]);
      expect([204, 409]).toContain(pw.status);
      expect([201, 401]).toContain(mk.status);
      if (pw.status !== 204) continue;
      const user = await prisma.user.findUnique({ where: { id: u.user.id } });
      const rows = await prisma.mcpToken.findMany({
        where: { userId: u.user.id, revokedAt: null },
      });
      expect(rows.length).toBeLessThanOrEqual(1);
      for (const r of rows)
        expect(r.createdAt.getTime()).toBeGreaterThanOrEqual(user?.updatedAt.getTime() ?? 0);
    }
  }, 60_000);
});

void Role;
