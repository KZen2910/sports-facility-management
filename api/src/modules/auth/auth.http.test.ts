import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import { expectNoSecrets } from "../../../test/assertions";

// Test API qua app thật nhưng KHÔNG chạm DB: các request đều dừng trước truy vấn
// (validate, lỗi body, logout, thiếu cookie...). Trường hợp cần DB nằm ở auth.int.test.ts.

const validRegister = {
  name: "Nguyễn Văn A",
  email: "test-http@test.local",
  password: "abcd1234",
  confirmPassword: "abcd1234",
};

const expiredToken = () => {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    { sub: "1", role: "CUSTOMER", iat: now - 100, exp: now - 1 },
    process.env["JWT_SECRET"] ?? "",
    { algorithm: "HS256" },
  );
};

const fieldsOf = (res: request.Response): string[] =>
  (res.body.error.details as { field: string }[]).map((d) => d.field);

describe("POST /api/auth/register – dữ liệu sai (không cần DB)", () => {
  it("TC-010: body {} → 400, đủ 4 trường, thông báo tiếng Việt", async () => {
    const res = await request(app).post("/api/auth/register").send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(fieldsOf(res)).toEqual(["name", "email", "password", "confirmPassword"]);
    expect(res.body.error.details).toContainEqual({
      field: "name",
      message: "Vui lòng nhập họ tên",
    });
    expectNoSecrets(res.body);
  });

  it("TC-011: họ tên 1 ký tự", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...validRegister, name: "A" });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: "name", message: "Họ tên cần từ 2 đến 100 ký tự" },
    ]);
  });

  it("TC-022: nhập lại mật khẩu không khớp", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...validRegister, confirmPassword: "abcd12345" });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: "confirmPassword", message: "Mật khẩu nhập lại không khớp" },
    ]);
  });

  it("TC-014: name sai kiểu → 400, không 500", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...validRegister, name: ["An"] });
    expect(res.status).toBe(400);
  });

  it("TC-141: lỗi mật khẩu không lặp lại giá trị đã gửi", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...validRegister, password: "abcdefgh", confirmPassword: "abcdefgh" });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain("abcdefgh");
    expectNoSecrets(res.body);
  });

  it("TC-027: JSON hỏng → 400 BAD_REQUEST, không 500", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send('{"name":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: "BAD_REQUEST", message: "Dữ liệu gửi lên không đúng định dạng JSON" },
    });
  });

  it("TC-147 / BUG-01: charset không hỗ trợ → 415, không 500", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json; charset=latin1")
      .send('{"email":"a@b.cd","password":"x"}');
    expect(res.status).toBe(415);
    expect(res.body).toEqual({
      error: {
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: "Định dạng dữ liệu gửi lên không được hỗ trợ",
      },
    });
  });

  it("TC-147 / BUG-01: Content-Encoding không hỗ trợ → 415, không 500", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "compress")
      .send('{"email":"a@b.cd","password":"x"}');
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("TC-147 / BUG-01: Content-Encoding br nhưng body không nén → 4xx, không 500", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "br")
      .send('{"email":"a@b.cd","password":"x"}');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(res.body.error.code).not.toBe("INTERNAL_ERROR");
  });

  it("TC-028: form urlencoded (API chỉ nhận JSON) → 400", async () => {
    const res = await request(app).post("/api/auth/register").type("form").send(validRegister);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("TC-029: body > 100 KB → 413 PAYLOAD_TOO_LARGE, không 500", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...validRegister, name: "a".repeat(200_000) });
    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Dữ liệu gửi lên quá lớn" },
    });
  });
});

describe("POST /api/auth/login – dữ liệu sai (không cần DB)", () => {
  it.each([
    [{ password: "x" }, "email", "Vui lòng nhập email"],
    [{ email: "a@test.local" }, "password", "Vui lòng nhập mật khẩu"],
    [{ email: "a@test.local", password: "" }, "password", "Vui lòng nhập mật khẩu"],
    [{ email: "abc", password: "x" }, "email", "Email không hợp lệ"],
  ])("TC-060: %j → 400 ở %s (không phải 401)", async (body, field, message) => {
    const res = await request(app).post("/api/auth/login").send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field, message }]);
  });

  it("TC-063: email là object hoặc chuỗi SQL injection → 400", async () => {
    for (const email of [{ $ne: null }, "' OR '1'='1"]) {
      const res = await request(app).post("/api/auth/login").send({ email, password: "x" });
      expect(res.status).toBe(400);
    }
  });
});

describe("POST /api/auth/logout (AC-03.3)", () => {
  const expectClearedCookie = (res: request.Response) => {
    const cookie = (res.get("Set-Cookie") ?? []).find((c) => c.startsWith("access_token="));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/^access_token=;/);
    expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  };

  it("TC-072: không có cookie → 204, vẫn xoá cookie", async () => {
    const res = await request(app).post("/api/auth/logout");
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expectClearedCookie(res);
  });

  it("TC-073: cookie hết hạn hoặc cookie giả → 204", async () => {
    for (const token of [expiredToken(), "abc"]) {
      const res = await request(app)
        .post("/api/auth/logout")
        .set("Cookie", `access_token=${token}`);
      expect(res.status).toBe(204);
      expectClearedCookie(res);
    }
  });
});

describe("GET /api/auth/me và route cần đăng nhập (không cần DB)", () => {
  it("TC-081: không có cookie → 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: "UNAUTHORIZED", message: "Bạn cần đăng nhập" } });
  });

  it("TC-082: cookie hết hạn → 401 SESSION_EXPIRED", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `access_token=${expiredToken()}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
  });

  it("TC-100: POST /api/bookings không có cookie → 401 UNAUTHORIZED", async () => {
    const res = await request(app).post("/api/bookings").send({
      courtId: 1,
      startAt: "2030-01-01T11:00:00.000Z",
      endAt: "2030-01-01T12:00:00.000Z",
    });
    expect(res.status).toBe(401);
    expect(res.body.error).toEqual({ code: "UNAUTHORIZED", message: "Bạn cần đăng nhập" });
  });
});

describe("Chung", () => {
  it("TC-107: /api/health không cookie và với cookie hết hạn đều 200", async () => {
    expect((await request(app).get("/api/health")).status).toBe(200);
    const withExpired = await request(app)
      .get("/api/health")
      .set("Cookie", `access_token=${expiredToken()}`);
    expect(withExpired.status).toBe(200);
  });

  it("TC-143: CORS chỉ cho origin của frontend, có credentials", async () => {
    const evil = await request(app).post("/api/auth/logout").set("Origin", "https://evil.example");
    expect(evil.get("Access-Control-Allow-Origin")).toBeUndefined();

    const local = await request(app)
      .post("/api/auth/logout")
      .set("Origin", "http://localhost:3000");
    expect(local.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");
    expect(local.get("Access-Control-Allow-Credentials")).toBe("true");
  });

  it("TC-144: không có X-Powered-By, có header Helmet", async () => {
    const res = await request(app).post("/api/auth/logout");
    expect(res.get("X-Powered-By")).toBeUndefined();
    expect(res.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("TC-146: GET /api/auth/login và /logout → 404 JSON", async () => {
    for (const path of ["/api/auth/login", "/api/auth/logout"]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
      expect(res.get("Set-Cookie")).toBeUndefined();
    }
  });
});
