import { Writable } from "node:stream";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createHttpLogger, httpLogLevel } from "./httpLogger";
import { REDACT_CENSOR, createLogger } from "./logger";

// realtime-slots T-2 (review bảo mật): log truy cập không ghi x-client-ip / x-forwarded-for; dòng 200
// của luồng SSE công khai chỉ ở mức debug.

const memory = () => {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lines.push(...chunk.toString("utf8").split("\n").filter(Boolean));
      cb();
    },
  });
  return { lines, stream };
};

const appAt = (level: "info" | "debug") => {
  const out = memory();
  const app = express();
  app.use(createHttpLogger(createLogger(level, out.stream)));
  app.get("/api/venues/:slug/availability/stream", (_req, res) => {
    res.status(200).end();
  });
  app.get("/api/venues/:slug/availability", (_req, res) => {
    res.json({});
  });
  return { app, out };
};

describe("realtime-slots log truy cập", () => {
  it("T-2: x-client-ip và x-forwarded-for bị che, giá trị IP không xuất hiện trong log", async () => {
    const { app, out } = appAt("info");
    await request(app)
      .get("/api/venues/a-b-c/availability")
      .set("x-client-ip", "203.0.113.77")
      .set("x-forwarded-for", "198.51.100.5, 10.0.0.1");
    expect(out.lines).toHaveLength(1);
    const raw = out.lines[0] ?? "";
    expect(raw).not.toContain("203.0.113.77");
    expect(raw).not.toContain("198.51.100.5");
    const entry = JSON.parse(raw) as { req: { headers: Record<string, string> } };
    expect(entry.req.headers["x-client-ip"]).toBe(REDACT_CENSOR);
    expect(entry.req.headers["x-forwarded-for"]).toBe(REDACT_CENSOR);
  });

  it("T-2: 200 của /availability/stream chỉ ở debug (info không có dòng nào), /availability vẫn info", async () => {
    const info = appAt("info");
    await request(info.app).get("/api/venues/a-b-c/availability/stream");
    expect(info.out.lines).toHaveLength(0);
    await request(info.app).get("/api/venues/a-b-c/availability");
    expect(info.out.lines).toHaveLength(1);

    const debug = appAt("debug");
    await request(debug.app).get("/api/venues/a-b-c/availability/stream/");
    const entry = JSON.parse(debug.out.lines[0] ?? "{}") as { level: number; msg: string };
    expect(entry.level).toBe(20);
    expect(entry.msg).toBe("GET /api/venues/a-b-c/availability/stream/ 200");
  });

  it("T-2: lỗi của luồng vẫn warn / error (httpLogLevel chỉ hạ 2xx xuống debug)", () => {
    const req = { originalUrl: "/api/venues/a-b-c/availability/stream", url: "/" };
    const level = (statusCode: number) =>
      httpLogLevel(req as never, { statusCode } as never, undefined);
    expect([200, 404, 429, 503].map(level)).toEqual(["debug", "warn", "warn", "error"]);
  });
});
