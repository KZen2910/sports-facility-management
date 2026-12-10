import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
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
  toolNames,
  type McpWorld,
} from "../../../test/mcpFixtures";

// TC-038: vai trò đọc từ DB ở MỌI request, cùng một token.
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
  vi.useRealTimers();
  setMcpEnabled(false);
  await cleanupTasksWorld();
});
afterAll(async () => {
  await stopServer();
  await prisma.$disconnect();
});

describe("đổi vai trò giữa các request", () => {
  it("TC-038 STAFF → ADMIN → CUSTOMER: danh sách tool đổi theo, tao_viec bị FORBIDDEN khi hạ quyền", async () => {
    const { write } = await tokensFor(w.nvA.user.id);
    const client = await connect(write);
    expect(await toolNames(client)).toContain("viec_cua_toi");
    expect(await toolNames(client)).not.toContain("lich_tong");

    await prisma.user.update({ where: { id: w.nvA.user.id }, data: { role: Role.ADMIN } });
    const asAdmin = await toolNames(client);
    expect(asAdmin).toContain("lich_tong");
    expect(asAdmin).toContain("tao_viec");
    expect(asAdmin).not.toContain("viec_cua_toi");

    await prisma.user.update({ where: { id: w.nvA.user.id }, data: { role: Role.CUSTOMER } });
    expect(await toolNames(client)).toEqual([
      "bao_gia",
      "chinh_sach",
      "don_cua_toi",
      "gio_trong",
      "tim_san",
    ]);
    const r = await call(client, "tao_viec", { tieu_de: "Sau khi hạ quyền" });
    expect(r.body).toMatchObject({ code: "FORBIDDEN" });
    expect(await prisma.task.count()).toBe(0);
  });
});
