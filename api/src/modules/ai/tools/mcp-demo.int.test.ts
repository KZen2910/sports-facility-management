import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../../generated/prisma/enums";
import { prisma } from "../../../lib/prisma";
import { ensureTestDatabase } from "../../../../test/db";
import {
  cleanupTasksWorld,
  mkTask,
  mkUser,
  testEmail,
  assign,
} from "../../../../test/taskFixtures";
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
} from "../../../../test/mcpFixtures";

// TC-101, TC-128: tool ghi MCP tôn trọng quy tắc demo của Kanban (tasks BR-15).
const { DEMO_STAFF, DEMO_ADMIN } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_STAFF: `test-demo-staff-${r()}@test.local`,
    DEMO_ADMIN: `test-demo-admin-${r()}@test.local`,
  };
});
vi.mock("../../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_STAFF, DEMO_ADMIN] } };
});
vi.mock("../../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [DEMO_STAFF, DEMO_ADMIN] }));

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

describe("tài khoản demo qua MCP", () => {
  it("TC-101 nhân viên demo: giống Kanban (transitionTask không chặn demo): chuyển bước việc của mình như thường", async () => {
    // Lệch TC-101: quy tắc Kanban (tasks.write.service.ts, transitionTask) KHÔNG có nhánh chặn demo cho
    // nhân viên; tool dùng chung service nên cùng hành vi. Token demo vốn không tạo được qua API (403).
    const demo = await mkUser(Role.STAFF, "NV demo", { email: DEMO_STAFF });
    await assign(demo.user.id, [w.A.id]);
    const t = await mkTask({ createdById: w.ql.user.id, assigneeId: demo.user.id });
    const client = await connect((await tokensFor(demo.user.id)).write);
    const r = await call(client, "cap_nhat_viec", {
      viec_id: t.id,
      trang_thai: "dang_lam",
      phien_ban: t.version,
    });
    expect(r.isError).toBe(false);
    expect((await prisma.task.findUnique({ where: { id: t.id } }))?.status).toBe("IN_PROGRESS");
  });

  it("TC-128 Quản lý demo tao_viec giao cho người không phải seed → DEMO_ACCOUNT_READONLY, không tạo", async () => {
    const demo = await mkUser(Role.ADMIN, "QL demo", { email: DEMO_ADMIN });
    const client = await connect((await tokensFor(demo.user.id)).write);
    const r = await call(client, "tao_viec", { tieu_de: "Việc demo", nguoi_lam_id: w.nvA.user.id });
    expect(r.isError).toBe(true);
    expect(r.body["code"]).toBe("DEMO_ACCOUNT_READONLY");
    expect(await prisma.task.count()).toBe(0);
  });
});

void testEmail;
