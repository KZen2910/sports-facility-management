import cookieParser from "cookie-parser";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../middlewares/errorHandler";
import { createDemoReadonlyGuard } from "./demoGuard";

// lib/demoGuard (people BE-4, TC-128): guard tách từ me.demo.ts, thêm tham số câu thông báo.
// Prisma giả: không cần DB.
const db = vi.hoisted(() => ({ user: { findUnique: vi.fn() } }));
vi.mock("./prisma", () => ({ prisma: db }));

const appWith = (guard: RequestHandler, userId: number | null) => {
  const a = express();
  a.use(cookieParser());
  a.post(
    "/x",
    (req, _res, next) => {
      if (userId !== null) req.user = { id: userId, role: "ADMIN", tokenVersion: 0 };
      next();
    },
    guard,
    (_req, res) => {
      res.json({ ok: true });
    },
  );
  a.use(errorHandler);
  return a;
};

beforeEach(() => {
  db.user.findUnique.mockReset();
  db.user.findUnique.mockImplementation(async ({ where }: { where: { id: number } }) =>
    where.id === 1 ? { email: "demo@demo.local" } : where.id === 2 ? { email: "x@y.z" } : null,
  );
});

describe("createDemoReadonlyGuard", () => {
  it("danh sách rỗng → cho qua, không đọc DB", async () => {
    const res = await request(appWith(createDemoReadonlyGuard([" ", ""]), 1)).post("/x");
    expect(res.status).toBe(200);
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it("câu mặc định giữ nguyên câu của my-account (M1)", async () => {
    const res = await request(appWith(createDemoReadonlyGuard(["DEMO@demo.local"]), 1)).post("/x");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: {
        code: "DEMO_ACCOUNT_READONLY",
        message: "Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ",
      },
    });
  });

  it("tham số câu thông báo (people Q9)", async () => {
    const guard = createDemoReadonlyGuard(
      ["demo@demo.local"],
      "Tài khoản demo không được thực hiện thao tác này",
    );
    const res = await request(appWith(guard, 1)).post("/x");
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe("Tài khoản demo không được thực hiện thao tác này");
  });

  it("tài khoản không phải demo → qua; không có req.user → 401; user đã xoá → 401 SESSION_EXPIRED", async () => {
    const guard = createDemoReadonlyGuard(["demo@demo.local"]);
    expect((await request(appWith(guard, 2)).post("/x")).status).toBe(200);
    expect((await request(appWith(guard, null)).post("/x")).body.error.code).toBe("UNAUTHORIZED");
    expect((await request(appWith(guard, 3)).post("/x")).body.error.code).toBe("SESSION_EXPIRED");
  });
});
