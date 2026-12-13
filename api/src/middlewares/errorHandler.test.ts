import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../generated/prisma/client";
import { AppError } from "../lib/errors";
import { setErrorReporter } from "../lib/errorReporter";
import { captureLogs, type LogCapture } from "../lib/logger";
import { errorHandler } from "./errorHandler";

// Log đi qua logger pino (bước 14): đọc dòng JSON thật bằng captureLogs()
let logs: LogCapture;
beforeEach(() => {
  logs = captureLogs();
});
afterEach(() => {
  logs.stop();
});

// TC-142 (BR-16): lỗi không lường trước (ví dụ mất kết nối DB) → 500 chung, không lộ chi tiết.

describe("errorHandler – lỗi không lường trước", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("trả 500 INTERNAL_ERROR, body không chứa thông điệp lỗi gốc hay stack", async () => {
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
    expect(logs.messages("error")).toEqual(["Lỗi không lường trước: POST /boom"]);
  });
});

describe("errorHandler – log lỗi Prisma (L-1)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("chỉ log name, code, meta đơn giản và stack ngắn; không log email, passwordHash", async () => {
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

    expect(logs.messages("error")).toHaveLength(1);
    const logged = logs.lines.join("\n");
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

      expect(logs.messages("error")).toEqual([]);
      const warned = logs.messages("warn");
      expect(warned).toHaveLength(1);
      expect(warned[0]).toMatch(/^\[server-busy\] .+: POST \/api\/boom$/);
      expect(logs.lines.join("\n")).not.toContain(SECRET);
    });
  }

  it("P2010 khác 1205 (ví dụ lỗi cú pháp) vẫn là 500", async () => {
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

describe("errorHandler – báo Sentry (bước 14)", () => {
  afterEach(() => {
    setErrorReporter(undefined);
  });

  const appThrowing = (err: unknown) => {
    const app = express();
    app.post("/boom", () => {
      throw err;
    });
    app.use(errorHandler);
    return app;
  };

  it("lỗi 500 được báo; lỗi Prisma chỉ báo tên + mã, không message gốc", async () => {
    const reported: unknown[] = [];
    setErrorReporter((e) => reported.push(e));
    const plain = new Error("mất kết nối");
    await request(appThrowing(plain)).post("/boom");
    expect(reported).toEqual([plain]);

    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Invalid invocation: { email: "secret@test.local" }',
      { code: "P2003", clientVersion: "7.10.1" },
    );
    await request(appThrowing(prismaError)).post("/boom");
    const sent = reported[1] as Error;
    expect(sent).not.toBe(prismaError);
    expect(sent.message).toBe("PrismaClientKnownRequestError P2003");
    expect(`${sent.message} ${sent.stack}`).not.toContain("secret@test.local");
  });

  it("lỗi 4xx (AppError, body hỏng) và 503 bận không báo", async () => {
    const reported: unknown[] = [];
    setErrorReporter((e) => reported.push(e));
    await request(appThrowing(new AppError(409, "BOOKING_CONFLICT", "trùng"))).post("/boom");
    await request(
      appThrowing(
        new Prisma.PrismaClientKnownRequestError("closed", {
          code: "P2028",
          clientVersion: "7.10.1",
        }),
      ),
    ).post("/boom");
    const app = express();
    app.use(express.json());
    app.post("/json", (_req, res) => {
      res.json({});
    });
    app.use(errorHandler);
    await request(app).post("/json").set("Content-Type", "application/json").send("{hỏng");
    expect(reported).toEqual([]);
  });
});

// excel-export TC-I17: đã gửi header (luồng file đang chạy dở) thì không ghi được JSON nữa → phá socket
describe("errorHandler – đã gửi header (headersSent)", () => {
  it("destroy response, không res.json; ghi log warn (không message gốc) và báo Sentry; client nhận kết nối bị ngắt", async () => {
    const reported: unknown[] = [];
    setErrorReporter((e) => reported.push(e));
    const app = express();
    let destroyed = 0;
    app.get("/half", (_req, res, next) => {
      res.once("close", () => destroyed++);
      res.status(200);
      res.setHeader("Content-Type", "application/octet-stream");
      res.write("PK\u0003\u0004 một phần");
      setImmediate(() => next(new Error("mất kết nối DB giữa chừng")));
    });
    app.use(errorHandler);
    const server = app.listen(0);
    try {
      const { port } = server.address() as { port: number };
      const outcome = await new Promise<string>((resolve) => {
        fetch(`http://127.0.0.1:${port}/half`)
          .then(async (res) => {
            try {
              await res.arrayBuffer();
              resolve("đọc đủ");
            } catch {
              resolve("bị ngắt");
            }
          })
          .catch(() => resolve("bị ngắt"));
      });
      expect(outcome).toBe("bị ngắt");
      await new Promise((r) => setTimeout(r, 30));
      expect(destroyed).toBe(1);
      // Vẫn là lỗi không lường trước: báo Sentry đúng một lần và có log, nhưng log không có message gốc
      expect(reported).toHaveLength(1);
      const warns = logs.entries().filter((e) => e["level"] === 40);
      expect(warns).toHaveLength(1);
      expect(warns[0]).toMatchObject({ errorName: "Error", method: "GET", path: "/half" });
      expect(JSON.stringify(logs.entries())).not.toContain("mất kết nối DB giữa chừng");
    } finally {
      setErrorReporter(undefined);
      server.close();
    }
  });

  it("lỗi bình thường chưa gửi header vẫn trả JSON", async () => {
    const app = express();
    app.get("/x", () => {
      throw new AppError(404, "NOT_FOUND", "không có");
    });
    app.use(errorHandler);
    const res = await request(app).get("/x");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});

// T-1: log đường dẫn che public_id phiên và bỏ query, kể cả khi lỗi ném từ router con (originalUrl)
describe("errorHandler – che public_id phiên trong log (T-1)", () => {
  // Sinh lúc chạy để gitleaks không báo nhầm là secret; 22 ký tự đúng dạng public_id phiên.
  const SECRET_ID = "Ab".repeat(11);

  it("500 và 503 log đường dẫn đã che, không chứa public_id hay query", async () => {
    const sub = express.Router();
    sub.delete("/sessions/:id", (_req, _res, next) => {
      next(new Error("boom"));
    });
    sub.patch("/sessions/:id", (_req, _res, next) => {
      next(
        new Prisma.PrismaClientKnownRequestError("closed", {
          code: "P2028",
          clientVersion: "7.10.1",
        }),
      );
    });
    const app = express();
    app.use("/api/me", sub);
    app.use(errorHandler);

    await request(app).delete(`/api/me/sessions/${SECRET_ID}?q=a@b.c`);
    await request(app).patch(`/api/me/sessions/${SECRET_ID}`);
    expect(logs.messages("error")).toEqual(["Lỗi không lường trước: DELETE /api/me/sessions/:id"]);
    expect(logs.lines.join("\n")).not.toContain(SECRET_ID);
    expect(logs.lines.join("\n")).not.toContain("a@b.c");
  });
});
