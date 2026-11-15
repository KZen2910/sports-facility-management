import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseEnv } from "./envSchema";

// M-2, M-3: kiểm tra biến môi trường, đặc biệt khi NODE_ENV=production.

// Sinh lúc chạy test, không viết chuỗi giống secret thật vào code (để gitleaks không báo nhầm).
const STRONG_SECRET = randomBytes(32).toString("hex");
const INTERNAL_KEY = randomBytes(32).toString("hex");
// Chuỗi mẫu trong api/.env.example
const EXAMPLE_PLACEHOLDER = "thay_bang_chuoi_ngau_nhien_it_nhat_32_ky_tu";

const base = {
  DATABASE_URL: "mysql://u:p@localhost:3306/db",
  JWT_SECRET: STRONG_SECRET,
};
const production = {
  ...base,
  NODE_ENV: "production",
  TRUST_PROXY: "1",
  INTERNAL_API_KEY: INTERNAL_KEY,
};

const errorsOf = (source: Record<string, string | undefined>) => {
  const r = parseEnv(source);
  return r.ok ? [] : r.errors;
};

describe("parseEnv – mọi môi trường", () => {
  it("development hợp lệ, TRUST_PROXY mặc định 0, tách ALLOWED_ORIGINS", () => {
    const r = parseEnv({
      ...base,
      NODE_ENV: "development",
      ALLOWED_ORIGINS: "http://a.test, http://b.test",
    });
    expect(r.ok && r.env.TRUST_PROXY).toBe(0);
    expect(r.ok && r.env.allowedOrigins).toEqual(["http://a.test", "http://b.test"]);
  });

  it("thiếu NODE_ENV → lỗi (không âm thầm chạy chế độ development, cookie mất Secure)", () => {
    expect(errorsOf(base).some((e) => e.startsWith("NODE_ENV"))).toBe(true);
  });

  it.each(["-1", "abc", "1.5"])("TRUST_PROXY=%s → lỗi", (value) => {
    expect(
      errorsOf({ ...base, NODE_ENV: "development", TRUST_PROXY: value }).some((e) =>
        e.startsWith("TRUST_PROXY"),
      ),
    ).toBe(true);
  });

  it("JWT_SECRET ngắn hơn 32 ký tự → lỗi", () => {
    expect(errorsOf({ ...base, NODE_ENV: "development", JWT_SECRET: "short" })).toEqual([
      "JWT_SECRET: JWT_SECRET phải dài ít nhất 32 ký tự",
    ]);
  });

  it("thông báo lỗi không chứa giá trị bí mật", () => {
    const leaked = errorsOf({
      ...production,
      JWT_SECRET: EXAMPLE_PLACEHOLDER,
    });
    expect(leaked.join(" ")).not.toContain("thay_bang_chuoi_ngau_nhien_it_nhat_32_ky_tu");
  });
});

describe("parseEnv – production (M-2, M-3)", () => {
  it("secret mạnh + TRUST_PROXY khai báo rõ → hợp lệ", () => {
    const r = parseEnv(production);
    expect(r.ok).toBe(true);
    expect(r.ok && r.env.TRUST_PROXY).toBe(1);
  });

  it("TRUST_PROXY=0 khai báo rõ vẫn hợp lệ", () => {
    expect(parseEnv({ ...production, TRUST_PROXY: "0" }).ok).toBe(true);
  });

  it("M-3: thiếu TRUST_PROXY → lỗi", () => {
    const { TRUST_PROXY: _omit, ...noProxy } = production;
    expect(errorsOf(noProxy).some((e) => e.startsWith("TRUST_PROXY"))).toBe(true);
  });

  it.each([
    "thay_bang_chuoi_ngau_nhien_it_nhat_32_ky_tu", // placeholder trong .env.example
    "test_only_jwt_secret_do_not_use_in_production_0123456789", // chuỗi test
    "ci_only_secret_with_at_least_32_characters", // chuỗi CI
    "my_app_secret_thay_bang_gia_tri_that_1234567", // chứa "thay_bang"
    "prefix_test_only_but_long_enough_to_pass_length", // chứa "test_only"
  ])("M-2: JWT_SECRET đã biết / mẫu (%s) → lỗi", (secret) => {
    expect(
      errorsOf({ ...production, JWT_SECRET: secret }).some((e) => e.startsWith("JWT_SECRET")),
    ).toBe(true);
  });

  it("M-2: các chuỗi mẫu vẫn dùng được khi development / test", () => {
    for (const NODE_ENV of ["development", "test"]) {
      expect(parseEnv({ ...base, NODE_ENV, JWT_SECRET: EXAMPLE_PLACEHOLDER }).ok).toBe(true);
    }
  });
});

describe("parseEnv – INTERNAL_API_KEY (CAO-1)", () => {
  it("development / test: không khai báo hoặc để trống vẫn hợp lệ", () => {
    for (const NODE_ENV of ["development", "test"]) {
      const r = parseEnv({ ...base, NODE_ENV });
      expect(r.ok && r.env.INTERNAL_API_KEY).toBeUndefined();
      expect(parseEnv({ ...base, NODE_ENV, INTERNAL_API_KEY: "" }).ok).toBe(true);
    }
  });

  it("ngắn hơn 32 ký tự → lỗi ở mọi môi trường", () => {
    expect(
      errorsOf({ ...base, NODE_ENV: "development", INTERNAL_API_KEY: "short" }).some((e) =>
        e.startsWith("INTERNAL_API_KEY"),
      ),
    ).toBe(true);
  });

  it("production thiếu INTERNAL_API_KEY → lỗi", () => {
    const { INTERNAL_API_KEY: _omit, ...noKey } = production;
    expect(errorsOf(noKey).some((e) => e.startsWith("INTERNAL_API_KEY"))).toBe(true);
    expect(
      errorsOf({ ...production, INTERNAL_API_KEY: "" }).some((e) =>
        e.startsWith("INTERNAL_API_KEY"),
      ),
    ).toBe(true);
  });

  it("production dùng chuỗi mẫu → lỗi, thông báo không chứa giá trị", () => {
    const errors = errorsOf({ ...production, INTERNAL_API_KEY: EXAMPLE_PLACEHOLDER });
    expect(errors.some((e) => e.startsWith("INTERNAL_API_KEY"))).toBe(true);
    expect(errors.join(" ")).not.toContain(EXAMPLE_PLACEHOLDER);
  });

  it("production có khoá mạnh → hợp lệ", () => {
    const r = parseEnv(production);
    expect(r.ok && r.env.INTERNAL_API_KEY).toBe(INTERNAL_KEY);
  });
});

describe("parseEnv – DEMO_READONLY_EMAILS (my-account M1)", () => {
  it("không đặt hoặc để trống → danh sách rỗng (không chặn ai)", () => {
    const unset = parseEnv({ ...base, NODE_ENV: "development" });
    const empty = parseEnv({ ...base, NODE_ENV: "development", DEMO_READONLY_EMAILS: " , " });
    expect(unset.ok && unset.env.DEMO_READONLY_EMAILS).toEqual([]);
    expect(empty.ok && empty.env.DEMO_READONLY_EMAILS).toEqual([]);
  });

  it("tách dấu phẩy, bỏ khoảng trắng, đổi về chữ thường", () => {
    const r = parseEnv({
      ...production,
      DEMO_READONLY_EMAILS: " Customer@Demo.vn,staff@demo.vn ,, ",
    });
    expect(r.ok && r.env.DEMO_READONLY_EMAILS).toEqual(["customer@demo.vn", "staff@demo.vn"]);
  });
});
