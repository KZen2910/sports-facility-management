import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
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
