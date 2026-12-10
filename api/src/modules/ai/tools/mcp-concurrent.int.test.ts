import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../../lib/prisma";
import { ensureTestDatabase } from "../../../../test/db";
import { cleanupTasksWorld, mkTask } from "../../../../test/taskFixtures";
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

// TC-098, TC-130: ghi song song qua MCP vẫn đúng khoá bảng Kanban.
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

describe("ghi song song", () => {
  it("TC-098 2 cap_nhat_viec cùng việc, cùng phien_ban (×20): đúng 1 thành công, 1 TASK_CHANGED", async () => {
    const client = await connect((await tokensFor(w.nvA.user.id)).write);
    for (let i = 0; i < 20; i++) {
      const t = await mkTask({ createdById: w.ql.user.id, assigneeId: w.nvA.user.id });
      const args = { viec_id: t.id, trang_thai: "dang_lam", phien_ban: t.version };
      const res = await Promise.all([
        call(client, "cap_nhat_viec", args),
        call(client, "cap_nhat_viec", args),
      ]);
      expect(
        res.filter((r) => !r.isError),
        `vòng ${i}`,
      ).toHaveLength(1);
      const failed = res.find((r) => r.isError);
      expect(failed?.body["code"]).toBe("TASK_CHANGED");
      expect((await prisma.task.findUnique({ where: { id: t.id } }))?.status).toBe(
        TaskStatus.IN_PROGRESS,
      );
    }
  }, 120_000);

  it("TC-130 5 tao_viec song song cho cùng cột (×20): đủ 5 việc, position khác nhau, không deadlock", async () => {
    const client = await connect((await tokensFor(w.ql.user.id)).write);
    for (let round = 0; round < 20; round++) {
      await prisma.task.deleteMany({});
      const res = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          call(client, "tao_viec", { tieu_de: `Việc ${round}-${i}`, nguoi_lam_id: w.nvA.user.id }),
        ),
      );
      for (const r of res) expect(r.isError, `vòng ${round}: ${r.text}`).toBe(false);
      const rows = await prisma.task.findMany({ where: { status: TaskStatus.ASSIGNED } });
      expect(rows).toHaveLength(5);
      expect(new Set(rows.map((r) => r.position)).size).toBe(5);
    }
  }, 180_000);
});
