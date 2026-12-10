import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { freezeNow, insertToken, mkUser, setMcpEnabled } from "../../../test/mcpFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// TC-011, TC-012: tối đa 5 token còn hiệu lực dù tạo song song (khoá dòng user trong transaction).
const make = (cookie: string, i: number) =>
  request(app)
    .post("/api/me/mcp-tokens")
    .set("Cookie", cookie)
    .send({ name: `đua ${i}` });
const active = (userId: number) =>
  prisma.mcpToken.count({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } } });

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

describe("tạo token song song", () => {
  it("TC-011 4 token + 2 POST song song ×20: đúng 1 thành công, 1 MCP_TOKEN_LIMIT, tổng 5", async () => {
    for (let round = 0; round < 20; round++) {
      const u = await mkUser(Role.CUSTOMER, `An ${round}`);
      for (let i = 0; i < 4; i++) await insertToken(u.user.id);
      const res = await Promise.all([make(u.cookie, 1), make(u.cookie, 2)]);
      expect(res.map((r) => r.status).sort(), `vòng ${round}`).toEqual([201, 422]);
      expect(res.find((r) => r.status === 422)?.body.error.code).toBe("MCP_TOKEN_LIMIT");
      expect(await active(u.user.id)).toBe(5);
    }
  }, 120_000);

  it("TC-012 8 POST song song khi chưa có token: đúng 5 thành công, 3 bị từ chối, tổng 5", async () => {
    for (let round = 0; round < 5; round++) {
      const u = await mkUser(Role.CUSTOMER, `Bình ${round}`);
      const res = await Promise.all(Array.from({ length: 8 }, (_, i) => make(u.cookie, i)));
      const statuses = res.map((r) => r.status);
      expect(statuses.filter((s) => s === 201)).toHaveLength(5);
      expect(statuses.filter((s) => s === 422)).toHaveLength(3);
      expect(await active(u.user.id)).toBe(5);
    }
  }, 120_000);
});
