import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createHttpLogger, httpLogLevel } from "./httpLogger";
import { REDACT_CENSOR, captureLogs, createLogger, logger } from "./logger";

// Bước 14: log bằng pino – che dữ liệu nhạy cảm (redact), không log body, đường dẫn bỏ query.

const memory = () => {
  const lines: string[] = [];
  const stream = { write: (line: string) => void lines.push(line) };
  const entries = () => lines.map((l) => JSON.parse(l) as Record<string, unknown>);
  return { lines, stream, entries };
};

const SECRET = "SieuBiMat#2026";
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.payload.signature";

describe("logger – redact", () => {
  it("che cookie, authorization, x-internal-key, set-cookie và các trường mật khẩu / token / SMTP_PASS", () => {
    const out = memory();
    const log = createLogger("info", out.stream);
    log.info(
      {
        req: {
          headers: {
            cookie: `access_token=${TOKEN}`,
            authorization: `Bearer ${TOKEN}`,
            "x-internal-key": SECRET,
            "user-agent": "vitest",
          },
        },
        res: { headers: { "set-cookie": `access_token=${TOKEN}; HttpOnly` } },
        password: SECRET,
        user: { passwordHash: "$2b$10$abcdefghijklmnopqrstuv", newPassword: SECRET, token: TOKEN },
        SMTP_PASS: SECRET,
        config: { SMTP_PASS: SECRET, currentPassword: SECRET, confirmPassword: SECRET },
      },
      "thử redact",
    );
    const raw = out.lines.join("\n");
    expect(raw).not.toContain(SECRET);
    expect(raw).not.toContain(TOKEN);
    expect(raw).not.toMatch(/\$2[aby]\$/);

    const [entry] = out.entries() as [Record<string, Record<string, Record<string, unknown>>>];
    expect(entry["req"]?.["headers"]?.["cookie"]).toBe(REDACT_CENSOR);
    expect(entry["req"]?.["headers"]?.["authorization"]).toBe(REDACT_CENSOR);
    expect(entry["req"]?.["headers"]?.["user-agent"]).toBe("vitest");
    expect(entry["res"]?.["headers"]?.["set-cookie"]).toBe(REDACT_CENSOR);
    expect(entry["user"]?.["token"]).toBe(REDACT_CENSOR);
  });

  it("che mã OTP trong object sự kiện nhưng giữ code ở gốc và err.code", () => {
    const out = memory();
    const log = createLogger("info", out.stream);
    const otp = "13".repeat(3);
    log.info(
      {
        event: { code: otp },
        data: { code: otp },
        input: { code: otp },
        code: "P2028",
        err: { code: "P2002" },
      },
      "otp",
    );
    const raw = out.lines.join("\n");
    expect(raw).not.toContain(otp);
    const [entry] = out.entries() as [Record<string, unknown>];
    expect((entry["event"] as Record<string, unknown>)["code"]).toBe(REDACT_CENSOR);
    expect(entry["code"]).toBe("P2028");
    expect((entry["err"] as Record<string, unknown>)["code"]).toBe("P2002");
  });

  it("logger chung khi NODE_ENV=test ghi vào bộ nhớ, đọc được bằng captureLogs", () => {
    const logs = captureLogs();
    logger.warn({ password: SECRET }, "dòng thử");
    logs.stop();
    logger.warn("sau khi stop");
    expect(logs.messages("warn")).toEqual(["dòng thử"]);
    expect(logs.lines.join("\n")).not.toContain(SECRET);
  });
});

describe("pino-http – log request", () => {
  const appWith = () => {
    const out = memory();
    const app = express();
    app.use(createHttpLogger(createLogger("info", out.stream)));
    app.use(express.json());
    app.post("/api/auth/login", (_req, res) => {
      res.cookie("access_token", TOKEN, { httpOnly: true });
      res.status(200).json({ data: { ok: true } });
    });
    app.get("/api/health", (_req, res) => {
      res.json({ status: "ok" });
    });
    const nested = express.Router();
    nested.get("/x", (_req, res) => {
      res.json({});
    });
    app.use("/api/nested", nested);
    app.get("/api/fail", (_req, res) => {
      res.status(503).json({ error: { code: "SERVER_BUSY", message: "bận" } });
    });
    return { app, out };
  };

  it("một dòng mỗi request, không có body, cookie / authorization / set-cookie bị che, bỏ query", async () => {
    const { app, out } = appWith();
    await request(app)
      .post("/api/auth/login?email=khach@test.local")
      .set("Cookie", `access_token=${TOKEN}`)
      .set("Authorization", `Bearer ${TOKEN}`)
      .send({ email: "khach@test.local", password: SECRET });

    expect(out.lines).toHaveLength(1);
    const raw = out.lines[0] ?? "";
    expect(raw).not.toContain(SECRET);
    expect(raw).not.toContain(TOKEN);
    expect(raw).not.toContain("khach@test.local");
    const entry = JSON.parse(raw) as {
      level: number;
      msg: string;
      req: { method: string; url: string; headers: Record<string, string> };
      res: { statusCode: number };
    };
    expect(entry.level).toBe(30);
    expect(entry.msg).toBe("POST /api/auth/login 200");
    expect(entry.req.url).toBe("/api/auth/login");
    expect(entry.req.headers["cookie"]).toBe(REDACT_CENSOR);
    expect(entry.req.headers["authorization"]).toBe(REDACT_CENSOR);
    expect(entry.res).toEqual({ statusCode: 200 });
  });

  it("route trong router con: thông điệp có đường dẫn đầy đủ", async () => {
    const { app, out } = appWith();
    await request(app).get("/api/nested/x?q=1");
    expect(out.entries()[0]?.["msg"]).toBe("GET /api/nested/x 200");
  });

  it("/api/health không log; 5xx → level error", async () => {
    const { app, out } = appWith();
    await request(app).get("/api/health");
    expect(out.lines).toHaveLength(0);
    await request(app).get("/api/fail");
    expect(out.entries()[0]?.["level"]).toBe(50);
  });

  it("httpLogLevel: 2xx info, 4xx warn, 5xx / có lỗi → error", () => {
    const req = {} as Parameters<typeof httpLogLevel>[0];
    const res = (statusCode: number) => ({ statusCode }) as Parameters<typeof httpLogLevel>[1];
    expect(httpLogLevel(req, res(201))).toBe("info");
    expect(httpLogLevel(req, res(404))).toBe("warn");
    expect(httpLogLevel(req, res(500))).toBe("error");
    expect(httpLogLevel(req, res(200), new Error("x"))).toBe("error");
  });
});
