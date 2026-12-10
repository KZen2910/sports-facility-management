import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { requireAuth } from "../../middlewares/auth";
import { errorHandler } from "../../middlewares/errorHandler";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupTasksWorld } from "../../../test/taskFixtures";
import {
  NOW,
  call,
  closeClients,
  connect,
  freezeNow,
  mcpWorld,
  setMcpEnabled,
  stopServer,
  tokensFor,
  type McpWorld,
} from "../../../test/mcpFixtures";
import {
  TASKS_WRITE_MESSAGE,
  createTasksWriteLimiter,
  tasksWriteKeyOf,
  tasksWriteStore,
} from "../tasks/tasks.rateLimit";

// TC-148..TC-150: tool ghi MCP và route ghi Kanban dùng CHUNG bộ đếm 120 / 15 phút / tài khoản.
const webApp = () => {
  const a = express();
  a.use(cookieParser());
  a.post("/w", requireAuth, createTasksWriteLimiter(120, tasksWriteStore), (_req, res) => {
    res.status(204).end();
  });
  a.use(errorHandler);
  return a;
};
const webWrite = (a: express.Express, cookie: string) =>
  request(a).post("/w").set("Cookie", cookie);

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
  await tasksWriteStore.resetKey(tasksWriteKeyOf(w.ql.user.id));
  await cleanupTasksWorld();
});
afterAll(async () => {
  await stopServer();
  await prisma.$disconnect();
});

describe("bộ đếm ghi dùng chung (TC-148..TC-150)", () => {
  it("TC-148 120 lần ghi qua web rồi tao_viec → TOO_MANY_REQUESTS, không tạo việc", async () => {
    const a = webApp();
    for (let i = 0; i < 120; i++) expect((await webWrite(a, w.ql.cookie)).status).toBe(204);
    const client = await connect((await tokensFor(w.ql.user.id)).write);
    const r = await call(client, "tao_viec", { tieu_de: "Việc bị chặn" });
    expect(r.isError).toBe(true);
    expect(r.body).toEqual({ code: "TOO_MANY_REQUESTS", message: TASKS_WRITE_MESSAGE });
    expect(await prisma.task.count()).toBe(0);
  });

  it("TC-149 120 lần ghi qua MCP rồi 1 lần web → 429; tài khoản khác không bị; sau 15 phút reset", async () => {
    const client = await connect((await tokensFor(w.ql.user.id)).write);
    for (let i = 0; i < 120; i++) {
      const r = await call(client, "tao_viec", { tieu_de: `Việc số ${i}` });
      expect(r.isError, `lần ${i + 1}`).toBe(false);
    }
    const a = webApp();
    const blocked = await webWrite(a, w.ql.cookie);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.message).toBe(TASKS_WRITE_MESSAGE);
    const other = await webWrite(a, w.nvA.cookie);
    expect(other.status).toBe(204);
    vi.setSystemTime(new Date(NOW.getTime() + 15 * 60_000 + 1000));
    expect((await webWrite(a, w.ql.cookie)).status).toBe(204);
  }, 60_000);

  it("TC-150 tool đọc không tăng bộ đếm ghi; tool ghi vẫn chạy", async () => {
    const client = await connect((await tokensFor(w.ql.user.id)).write);
    for (let i = 0; i < 30; i++)
      expect((await call(client, "danh_sach_viec", {})).isError).toBe(false);
    expect(await tasksWriteStore.get?.(tasksWriteKeyOf(w.ql.user.id))).toBeUndefined();
    expect((await call(client, "tao_viec", { tieu_de: "Việc sau khi đọc" })).isError).toBe(false);
  });
});
