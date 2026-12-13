import { Writable } from "node:stream";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createHttpLogger, redactPath } from "./httpLogger";
import { createLogger } from "./logger";

// L-5: `public_id` phiên trong URL thu hồi không nằm trong log truy cập.
const PUBLIC_ID = "AbCdEfGhIjKlMnOpQrStUv";

describe("redactPath", () => {
  it("rút gọn /api/me/sessions/<id> → :id, không đụng đường dẫn khác", () => {
    expect(redactPath(`/api/me/sessions/${PUBLIC_ID}`)).toBe("/api/me/sessions/:id");
    expect(redactPath("/api/me/sessions")).toBe("/api/me/sessions");
    expect(redactPath("/api/venues/abc")).toBe("/api/venues/abc");
  });

  it("log truy cập không chứa public_id", async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _enc, cb) {
        lines.push(...chunk.toString("utf8").split("\n").filter(Boolean));
        cb();
      },
    });
    const app = express();
    app.use(createHttpLogger(createLogger("info", stream)));
    const router = express.Router();
    router.delete("/:id", (_req, res) => {
      res.status(204).end();
    });
    app.use("/api/me/sessions", router);
    await request(app).delete(`/api/me/sessions/${PUBLIC_ID}`);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain(PUBLIC_ID);
    expect(lines[0]).toContain("/api/me/sessions/:id");
  });
});
