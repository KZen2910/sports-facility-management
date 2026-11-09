import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../generated/prisma/client";
import { errorHandler } from "./errorHandler";

// TC-142 (BR-16): lỗi không lường trước (ví dụ mất kết nối DB) → 500 chung, không lộ chi tiết.

describe("errorHandler – lỗi không lường trước", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("trả 500 INTERNAL_ERROR, body không chứa thông điệp lỗi gốc hay stack", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = express();
    app.post("/boom", () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:3306");
    });
    app.use(errorHandler);

    const res = await request(app).post("/boom");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Lỗi hệ thống, vui lòng thử lại sau" },
    });
    expect(res.text).not.toMatch(/ECONNREFUSED|at |\.ts/);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });
});

describe("errorHandler – log lỗi Prisma (L-1)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("chỉ log name, code, meta đơn giản và stack ngắn; không log email, passwordHash", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Invalid `prisma.user.create()` invocation: { email: "secret@test.local", passwordHash: "$2b$10$abcdefghijklmnopqrstuv" }',
      {
        code: "P2003",
        clientVersion: "7.10.1",
        meta: {
          modelName: "User",
          driverAdapterError: { cause: { originalMessage: "Duplicate entry 'secret@test.local'" } },
        },
      },
    );
    const app = express();
    app.post("/boom", () => {
      throw prismaError;
    });
    app.use(errorHandler);

    const res = await request(app).post("/boom");
    expect(res.status).toBe(500);

    const logged = consoleError.mock.calls
      .flat()
      .map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : JSON.stringify(a)))
      .join("\n");
    expect(logged).not.toContain("secret@test.local");
    expect(logged).not.toMatch(/\$2[aby]\$/);
    expect(logged).toContain("PrismaClientKnownRequestError");
    expect(logged).toContain("P2003");
    expect(logged).toContain('"modelName":"User"');
  });
});

describe("errorHandler – hệ thống bận (P2028, MySQL 1205) → 503 SERVER_BUSY", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const SECRET = "secret@test.local";
  const busyErrors = {
    "P2028 (transaction quá thời gian)": new Prisma.PrismaClientKnownRequestError(
      `Transaction already closed: { email: "${SECRET}" }`,
      { code: "P2028", clientVersion: "7.10.1" },
    ),
    "1205 (chờ khoá quá lâu)": new Prisma.PrismaClientKnownRequestError(
      `Raw query failed. Code: 1205. Message: Lock wait timeout exceeded; email = "${SECRET}"`,
      {
        code: "P2010",
        clientVersion: "7.10.1",
        meta: {
          driverAdapterError: {
            name: "DriverAdapterError",
            cause: { originalCode: "1205", kind: "mysql", message: `Lock wait ${SECRET}` },
          },
        },
      },
    ),
  };

  for (const [name, error] of Object.entries(busyErrors)) {
    it(`${name}: 503, body không lộ chi tiết, log một dòng không chứa tham số`, async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const app = express();
      app.post("/api/boom", () => {
        throw error;
      });
      app.use(errorHandler);

      const res = await request(app).post("/api/boom?email=" + SECRET);
      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        error: { code: "SERVER_BUSY", message: "Hệ thống đang bận, vui lòng thử lại" },
      });
      expect(res.text).not.toMatch(/secret|P20|1205|Lock wait/);

      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleWarn).toHaveBeenCalledTimes(1);
      const logged = consoleWarn.mock.calls.flat().map(String).join("\n");
      expect(logged).toMatch(/^\[server-busy\] .+: POST \/api\/boom$/);
      expect(logged).not.toContain(SECRET);
    });
  }

  it("P2010 khác 1205 (ví dụ lỗi cú pháp) vẫn là 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = express();
    app.post("/boom", () => {
      throw new Prisma.PrismaClientKnownRequestError("Raw query failed. Code: 1064", {
        code: "P2010",
        clientVersion: "7.10.1",
        meta: { driverAdapterError: { cause: { originalCode: "1064", kind: "mysql" } } },
      });
    });
    app.use(errorHandler);

    const res = await request(app).post("/boom");
    expect(res.status).toBe(500);
  });
});
