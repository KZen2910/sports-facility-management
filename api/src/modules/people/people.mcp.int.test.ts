import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  freezeNow,
  insertToken,
  listTools,
  mkUser,
  setMcpEnabled,
} from "../../../test/mcpFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// TC-034, TC-036, TC-201: Quản lý đặt lại mật khẩu → thu hồi token; chỉ ngừng hoạt động → không thu hồi.
const revoked = async (userId: number) =>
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
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("API people và token MCP", () => {
  it("TC-034 đặt lại mật khẩu NV-A thu hồi 2 token của NV-A; token của Quản lý và NV khác không đổi", async () => {
    const ql = await mkUser(Role.ADMIN, "QL");
    const nvA = await mkUser(Role.STAFF, "NV A");
    const nvB = await mkUser(Role.STAFF, "NV B");
    const a1 = await insertToken(nvA.user.id);
    await insertToken(nvA.user.id);
    const qlTok = await insertToken(ql.user.id);
    const bTok = await insertToken(nvB.user.id);
    const res = await request(app)
      .post(`/api/admin/staff/${nvA.user.id}/reset-password`)
      .set("Cookie", ql.cookie)
      .send({});
    expect(res.status).toBe(200);
    expect(await revoked(nvA.user.id)).toEqual([true, true]);
    expect(await revoked(ql.user.id)).toEqual([false]);
    expect(await revoked(nvB.user.id)).toEqual([false]);
    expect((await listTools(a1.token)).status).toBe(401);
    expect((await listTools(qlTok.token)).status).toBe(200);
    expect((await listTools(bTok.token)).status).toBe(200);
  });

  it("TC-036 chỉ ngừng hoạt động: không thu hồi, token bị từ chối; mở lại dùng được", async () => {
    const ql = await mkUser(Role.ADMIN, "QL");
    const nvA = await mkUser(Role.STAFF, "NV A");
    const t = await insertToken(nvA.user.id);
    const off = await request(app)
      .patch(`/api/admin/staff/${nvA.user.id}/status`)
      .set("Cookie", ql.cookie)
      .send({ isActive: false });
    expect(off.status).toBe(200);
    expect(await revoked(nvA.user.id)).toEqual([false]);
    expect((await listTools(t.token)).status).toBe(401);
    await request(app)
      .patch(`/api/admin/staff/${nvA.user.id}/status`)
      .set("Cookie", ql.cookie)
      .send({ isActive: true });
    expect((await listTools(t.token)).status).toBe(200);
  });

  it("TC-201 không có thao tác gộp đặt lại mật khẩu + ngừng hoạt động: thử gộp bị từ chối, không đổi gì", async () => {
    const ql = await mkUser(Role.ADMIN, "QL");
    const nvA = await mkUser(Role.STAFF, "NV A");
    await insertToken(nvA.user.id);
    const res = await request(app)
      .patch(`/api/admin/staff/${nvA.user.id}/status`)
      .set("Cookie", ql.cookie)
      .send({ isActive: false, resetPassword: true });
    expect(res.status).toBe(400);
    expect(await revoked(nvA.user.id)).toEqual([false]);
  });
});
