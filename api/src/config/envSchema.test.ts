import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DEV_CHECKIN_QR_SECRET, DEV_PASSWORD_RESET_SECRET, parseEnv } from "./envSchema";

// M-2, M-3: kiểm tra biến môi trường, đặc biệt khi NODE_ENV=production.

// Sinh lúc chạy test, không viết chuỗi giống secret thật vào code (để gitleaks không báo nhầm).
const STRONG_SECRET = randomBytes(32).toString("hex");
const INTERNAL_KEY = randomBytes(32).toString("hex");
const QR_SECRET = randomBytes(32).toString("hex");
const RESET_SECRET = randomBytes(32).toString("hex");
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
  CHECKIN_QR_SECRET: QR_SECRET,
  PASSWORD_RESET_SECRET: RESET_SECRET,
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

// ----- Email (bước 12, design email 3.3, BE-1) -----

describe("email TC-080 – biến email: mặc định, chuỗi rỗng", () => {
  const dev = { ...base, NODE_ENV: "development" };

  it("không có biến email → mặc định", () => {
    const r = parseEnv(dev);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.env.SMTP_HOST).toBeUndefined();
    expect(r.env.SMTP_PORT).toBe(1025);
    expect(r.env.SMTP_SECURE).toBe(false);
    expect(r.env.SMTP_FROM).toBe("Sân thể thao <no-reply@sfm.local>");
    expect(r.env.WEB_URL).toBe("http://localhost:3000");
  });

  it("mọi biến email = '' coi như không đặt", () => {
    const r = parseEnv({
      ...dev,
      SMTP_HOST: "",
      SMTP_PORT: "",
      SMTP_SECURE: "",
      SMTP_USER: "",
      SMTP_PASS: "",
      SMTP_FROM: "",
      WEB_URL: "",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.env.SMTP_HOST).toBeUndefined();
    expect(r.env.SMTP_USER).toBeUndefined();
    expect(r.env.SMTP_PORT).toBe(1025);
    expect(r.env.WEB_URL).toBe("http://localhost:3000");
  });
});

describe("email TC-081 – SMTP_USER / SMTP_PASS có cả hai hoặc không", () => {
  it.each(["development", "production"])(
    "%s: chỉ một trong hai → lỗi, không in mật khẩu",
    (env) => {
      const source = env === "production" ? production : { ...base, NODE_ENV: env };
      const onlyUser = errorsOf({ ...source, SMTP_USER: "u" });
      const onlyPass = errorsOf({ ...source, SMTP_PASS: "QA-SECRET" });
      expect(onlyUser.some((e) => e.startsWith("SMTP_PASS"))).toBe(true);
      expect(onlyPass.some((e) => e.startsWith("SMTP_USER"))).toBe(true);
      expect(onlyPass.join("\n")).not.toContain("QA-SECRET");
      expect(errorsOf({ ...source, SMTP_USER: "u", SMTP_PASS: "QA-SECRET" })).toEqual([]);
      expect(errorsOf(source)).toEqual([]);
    },
  );
});

describe("email TC-082 – SMTP_FROM không CR / LF, đúng dạng", () => {
  const dev = { ...base, NODE_ENV: "development" };
  it.each(["A <a@b.vn>\r\nBcc: x@y.com", "A <a@b.vn>\nBcc: x@y.com", "a@b.vn\r", "Sân thể thao"])(
    "%j → lỗi",
    (from) => {
      expect(errorsOf({ ...dev, SMTP_FROM: from }).some((e) => e.startsWith("SMTP_FROM"))).toBe(
        true,
      );
    },
  );
  it.each(["a@b.vn", "Sân thể thao <no-reply@b.vn>"])("%j → ok", (from) => {
    expect(errorsOf({ ...dev, SMTP_FROM: from })).toEqual([]);
  });
});

describe('email TC-082b – SMTP_FROM không có , ; " (L-1)', () => {
  const dev = { ...base, NODE_ENV: "development" };
  it.each([
    "Sân, Hỗ trợ <no-reply@b.vn>",
    "Sân; Hỗ trợ <no-reply@b.vn>",
    '"Sân" <no-reply@b.vn>',
    'Sân "A <no-reply@b.vn>',
    "a,b@b.vn",
    "a@b.vn;c@d.vn",
    "Sân <a,b@b.vn>",
  ])("%j → lỗi", (from) => {
    const errors = errorsOf({ ...dev, SMTP_FROM: from });
    expect(errors.some((e) => e.startsWith("SMTP_FROM"))).toBe(true);
  });
  it.each(["Sân thể thao – Hỗ trợ <no-reply@b.vn>", "Sân (CLB) <no-reply@b.vn>"])(
    "%j → ok",
    (from) => {
      expect(errorsOf({ ...dev, SMTP_FROM: from })).toEqual([]);
    },
  );
});

describe("email TC-074 – EMAIL_DAILY_LIMIT (M-2)", () => {
  const dev = { ...base, NODE_ENV: "development" };
  it("mặc định 200; chuỗi rỗng coi như không đặt", () => {
    for (const source of [dev, { ...dev, EMAIL_DAILY_LIMIT: "" }]) {
      const r = parseEnv(source);
      expect(r.ok && r.env.EMAIL_DAILY_LIMIT).toBe(200);
    }
  });
  it("đặt 50 → 50", () => {
    const r = parseEnv({ ...dev, EMAIL_DAILY_LIMIT: "50" });
    expect(r.ok && r.env.EMAIL_DAILY_LIMIT).toBe(50);
  });
  it.each(["0", "-1", "1.5", "abc", "10 "])("%j → lỗi", (value) => {
    const errors = errorsOf({ ...dev, EMAIL_DAILY_LIMIT: value });
    expect(errors.some((e) => e.startsWith("EMAIL_DAILY_LIMIT"))).toBe(true);
  });
});

describe("email TC-083 – WEB_URL chỉ là origin [Q-QA-11]", () => {
  const dev = { ...base, NODE_ENV: "development" };
  it("bỏ MỘT '/' cuối", () => {
    const r = parseEnv({ ...dev, WEB_URL: "https://sfm.example/" });
    expect(r.ok && r.env.WEB_URL).toBe("https://sfm.example");
  });
  it.each([
    "ftp://x",
    "localhost:3000",
    "javascript:alert(1)",
    "https://sfm.example/app",
    "https://sfm.example?x=1",
    "https://sfm.example/#x",
  ])("%j → lỗi (không tự cắt)", (url) => {
    expect(errorsOf({ ...dev, WEB_URL: url }).some((e) => e.startsWith("WEB_URL"))).toBe(true);
  });
});

describe("email TC-084 – SMTP_PORT, SMTP_SECURE", () => {
  const dev = { ...base, NODE_ENV: "development" };
  it.each(["0", "65536", "abc", "1.5"])("SMTP_PORT=%s → lỗi", (port) => {
    expect(errorsOf({ ...dev, SMTP_PORT: port }).some((e) => e.startsWith("SMTP_PORT"))).toBe(true);
  });
  it("SMTP_PORT=587 → 587", () => {
    const r = parseEnv({ ...dev, SMTP_PORT: "587" });
    expect(r.ok && r.env.SMTP_PORT).toBe(587);
  });
  it.each(["yes", "TRUE", "1"])("SMTP_SECURE=%s → lỗi", (v) => {
    expect(errorsOf({ ...dev, SMTP_SECURE: v }).some((e) => e.startsWith("SMTP_SECURE"))).toBe(
      true,
    );
  });
  it.each([
    ["true", true],
    ["false", false],
  ])("SMTP_SECURE=%s → %s", (v, expected) => {
    const r = parseEnv({ ...dev, SMTP_SECURE: v });
    expect(r.ok && r.env.SMTP_SECURE).toBe(expected);
  });
});

describe("email TC-085 – production bật email (có SMTP_HOST) [TL-6, Q-QA-11]", () => {
  const ok = {
    ...production,
    SMTP_HOST: "smtp.example.vn",
    SMTP_PORT: "587",
    SMTP_FROM: "Sân thể thao <no-reply@sfm.example>",
    WEB_URL: "https://sfm.example",
    SMTP_USER: "u",
    SMTP_PASS: "QA-SECRET-PASS",
  };
  const without = (key: keyof typeof ok) => {
    const copy: Record<string, string> = { ...ok };
    delete copy[key];
    return copy;
  };

  it.each([
    ["thiếu SMTP_PORT", without("SMTP_PORT"), "SMTP_PORT"],
    ["thiếu SMTP_FROM", without("SMTP_FROM"), "SMTP_FROM"],
    ["thiếu WEB_URL", without("WEB_URL"), "WEB_URL"],
    ["WEB_URL http://", { ...ok, WEB_URL: "http://sfm.example" }, "WEB_URL"],
    ["SMTP_FROM mẫu", { ...ok, SMTP_FROM: "Sân <no-reply@sfm.local>" }, "SMTP_FROM"],
    ["SMTP_FROM mẫu chữ hoa", { ...ok, SMTP_FROM: "no-reply@SFM.LOCAL" }, "SMTP_FROM"],
  ])("%s → lỗi rõ tên biến, không in SMTP_PASS", (_name, source, key) => {
    const errors = errorsOf(source);
    expect(errors.some((e) => e.startsWith(key))).toBe(true);
    expect(errors.join("\n")).not.toContain("QA-SECRET-PASS");
  });

  it("đủ và đúng → ok", () => {
    expect(errorsOf(ok)).toEqual([]);
  });
});

describe("email TC-086 – production KHÔNG có SMTP_HOST: email tắt, không bắt gì thêm", () => {
  it("parseEnv ok (CI production-smoke không cần secret SMTP)", () => {
    const r = parseEnv(production);
    expect(r.ok).toBe(true);
    expect(r.ok && r.env.SMTP_HOST).toBeUndefined();
  });
  it("production không SMTP_HOST, WEB_URL http vẫn ok (chỉ bắt khi bật email)", () => {
    expect(errorsOf({ ...production, WEB_URL: "http://localhost:3000" })).toEqual([]);
  });
});

describe("parseEnv – vận hành (bước 14: LOG_LEVEL, API_DOCS_ENABLED, Sentry)", () => {
  const dev = { ...base, NODE_ENV: "development" };
  const envOf = (source: Record<string, string | undefined>) => {
    const r = parseEnv(source);
    if (!r.ok) throw new Error(r.errors.join("; "));
    return r.env;
  };

  it("mặc định: LOG_LEVEL info, docs bật khi dev, tắt khi production; Sentry tắt", () => {
    expect(envOf(dev)).toMatchObject({
      LOG_LEVEL: "info",
      apiDocsEnabled: true,
      SENTRY_ENVIRONMENT: "development",
    });
    expect(envOf(dev).SENTRY_DSN).toBeUndefined();
    expect(envOf(production).apiDocsEnabled).toBe(false);
    expect(envOf(production).SENTRY_DSN).toBeUndefined();
  });

  it("API_DOCS_ENABLED ghi đè: true bật cả production, false tắt cả dev; giá trị lạ → lỗi", () => {
    expect(envOf({ ...production, API_DOCS_ENABLED: "true" }).apiDocsEnabled).toBe(true);
    expect(envOf({ ...dev, API_DOCS_ENABLED: "false" }).apiDocsEnabled).toBe(false);
    expect(envOf({ ...production, API_DOCS_ENABLED: "" }).apiDocsEnabled).toBe(false);
    expect(errorsOf({ ...dev, API_DOCS_ENABLED: "yes" })[0]).toMatch(/^API_DOCS_ENABLED:/);
  });

  it("LOG_LEVEL chỉ nhận mức của pino", () => {
    expect(envOf({ ...dev, LOG_LEVEL: "debug" }).LOG_LEVEL).toBe("debug");
    expect(errorsOf({ ...dev, LOG_LEVEL: "verbose" })[0]).toMatch(/^LOG_LEVEL:/);
  });

  it("SENTRY_DSN là URL; lỗi không in giá trị; environment / release lấy từ env", () => {
    const dsn = "https://abc@o1.ingest.sentry.io/2";
    expect(
      envOf({ ...production, SENTRY_DSN: dsn, SENTRY_ENVIRONMENT: "demo", SENTRY_RELEASE: "v1" }),
    ).toMatchObject({ SENTRY_DSN: dsn, SENTRY_ENVIRONMENT: "demo", SENTRY_RELEASE: "v1" });
    expect(envOf({ ...production, RAILWAY_GIT_COMMIT_SHA: "c0ffee" }).SENTRY_RELEASE).toBe(
      "c0ffee",
    );
    expect(envOf({ ...production, SENTRY_DSN: "" }).SENTRY_DSN).toBeUndefined();
    const errors = errorsOf({ ...dev, SENTRY_DSN: "khong-phai-url-bi-mat" });
    expect(errors[0]).toMatch(/^SENTRY_DSN:/);
    expect(errors.join()).not.toContain("khong-phai-url-bi-mat");
  });
});

describe("parseEnv – CHECKIN_QR_SECRET (ADR-0015)", () => {
  it("development / test: không đặt hoặc để trống → dùng giá trị mặc định cố định", () => {
    for (const NODE_ENV of ["development", "test"]) {
      const r = parseEnv({ ...base, NODE_ENV });
      expect(r.ok && r.env.CHECKIN_QR_SECRET).toBe(DEV_CHECKIN_QR_SECRET);
      const empty = parseEnv({ ...base, NODE_ENV, CHECKIN_QR_SECRET: "" });
      expect(empty.ok && empty.env.CHECKIN_QR_SECRET).toBe(DEV_CHECKIN_QR_SECRET);
    }
  });

  it("ngắn hơn 32 ký tự → lỗi ở mọi môi trường", () => {
    expect(
      errorsOf({ ...base, NODE_ENV: "development", CHECKIN_QR_SECRET: "short" }).some((e) =>
        e.startsWith("CHECKIN_QR_SECRET"),
      ),
    ).toBe(true);
  });

  it("production: trùng JWT_SECRET → lỗi (ADR-0015, review bảo mật T1)", () => {
    const errors = errorsOf({ ...production, CHECKIN_QR_SECRET: production.JWT_SECRET });
    expect(errors.some((e) => e.startsWith("CHECKIN_QR_SECRET"))).toBe(true);
    expect(errors.join()).not.toContain(production.JWT_SECRET);
  });

  it("production thiếu hoặc rỗng → lỗi", () => {
    const { CHECKIN_QR_SECRET: _omit, ...noKey } = production;
    expect(errorsOf(noKey).some((e) => e.startsWith("CHECKIN_QR_SECRET"))).toBe(true);
    expect(
      errorsOf({ ...production, CHECKIN_QR_SECRET: "" }).some((e) =>
        e.startsWith("CHECKIN_QR_SECRET"),
      ),
    ).toBe(true);
  });

  it("production dùng giá trị mặc định dev hoặc chuỗi mẫu → lỗi, thông báo không chứa giá trị", () => {
    for (const bad of [DEV_CHECKIN_QR_SECRET, EXAMPLE_PLACEHOLDER + "_xxxx"]) {
      const errors = errorsOf({ ...production, CHECKIN_QR_SECRET: bad });
      expect(errors.some((e) => e.startsWith("CHECKIN_QR_SECRET"))).toBe(true);
      expect(errors.join(" ")).not.toContain(bad);
    }
  });

  it("production có khoá mạnh → hợp lệ", () => {
    const r = parseEnv(production);
    expect(r.ok && r.env.CHECKIN_QR_SECRET).toBe(QR_SECRET);
  });
});

describe("parseEnv – PASSWORD_RESET_SECRET (ADR-0031, TC-1036..1038)", () => {
  const flagged = (source: Record<string, string | undefined>) =>
    errorsOf(source).filter((e) => e.startsWith("PASSWORD_RESET_SECRET"));

  it("development / test: không đặt hoặc để trống → dùng giá trị mặc định cố định", () => {
    for (const NODE_ENV of ["development", "test"]) {
      const r = parseEnv({ ...base, NODE_ENV });
      expect(r.ok && r.env.PASSWORD_RESET_SECRET).toBe(DEV_PASSWORD_RESET_SECRET);
      const empty = parseEnv({ ...base, NODE_ENV, PASSWORD_RESET_SECRET: "" });
      expect(empty.ok && empty.env.PASSWORD_RESET_SECRET).toBe(DEV_PASSWORD_RESET_SECRET);
    }
  });

  it("ngắn hơn 32 ký tự → lỗi ở mọi môi trường", () => {
    expect(
      flagged({ ...base, NODE_ENV: "development", PASSWORD_RESET_SECRET: "short" }),
    ).toHaveLength(1);
  });

  it("production: thiếu hoặc rỗng → lỗi", () => {
    const { PASSWORD_RESET_SECRET: _omit, ...noKey } = production;
    expect(flagged(noKey)).toHaveLength(1);
    expect(flagged({ ...production, PASSWORD_RESET_SECRET: "" })).toHaveLength(1);
  });

  it("production: giá trị mặc định dev, chuỗi mẫu, trùng JWT_SECRET hoặc CHECKIN_QR_SECRET → lỗi, không lộ giá trị", () => {
    const bads = [
      DEV_PASSWORD_RESET_SECRET,
      EXAMPLE_PLACEHOLDER + "_xxxx",
      production.JWT_SECRET,
      production.CHECKIN_QR_SECRET,
    ];
    for (const bad of bads) {
      const errors = flagged({ ...production, PASSWORD_RESET_SECRET: bad });
      expect(errors).toHaveLength(1);
      expect(errors.join(" ")).not.toContain(bad);
    }
  });

  it("production có khoá mạnh, khác hai khoá kia → hợp lệ", () => {
    const r = parseEnv(production);
    expect(r.ok && r.env.PASSWORD_RESET_SECRET).toBe(RESET_SECRET);
  });
});

describe("parseEnv – E2E_RELAX_RATE_LIMIT (khoá an toàn)", () => {
  const e2eUrl = "mysql://u:secretpw@localhost:3306/sfm_e2e";

  it("không đặt → false", () => {
    const r = parseEnv({ ...base, NODE_ENV: "development" });
    expect(r.ok && r.env.E2E_RELAX_RATE_LIMIT).toBe(false);
  });

  it('bật ("1" hoặc "true") + database *_e2e → ok, true', () => {
    for (const on of ["1", "true"]) {
      const r = parseEnv({
        ...production,
        DATABASE_URL: e2eUrl,
        E2E_RELAX_RATE_LIMIT: on,
      });
      expect(r.ok && r.env.E2E_RELAX_RATE_LIMIT).toBe(true);
    }
  });

  it("bật + database khác → lỗi, nêu tên biến, không in URL / mật khẩu", () => {
    const errors = errorsOf({ ...production, E2E_RELAX_RATE_LIMIT: "1" });
    expect(errors.some((e) => e.startsWith("E2E_RELAX_RATE_LIMIT"))).toBe(true);
    expect(errors.join(" ")).not.toContain("localhost:3306");
    const withPw = errorsOf({
      ...production,
      DATABASE_URL: "mysql://u:secretpw@localhost:3306/sfm",
      E2E_RELAX_RATE_LIMIT: "true",
    });
    expect(withPw.join(" ")).not.toContain("secretpw");
  });

  it("giá trị lạ → lỗi; chuỗi rỗng coi như không đặt", () => {
    expect(
      errorsOf({ ...base, NODE_ENV: "development", E2E_RELAX_RATE_LIMIT: "yes" }).length,
    ).toBeGreaterThan(0);
    const r = parseEnv({ ...base, NODE_ENV: "development", E2E_RELAX_RATE_LIMIT: "" });
    expect(r.ok && r.env.E2E_RELAX_RATE_LIMIT).toBe(false);
  });
});

describe("parseEnv – trợ lý AI (bước 24, BR-10)", () => {
  const okEnv = (extra: Record<string, string | undefined> = {}) => {
    const r = parseEnv({ ...base, NODE_ENV: "development", ...extra });
    if (!r.ok) throw new Error(r.errors.join("; "));
    return r.env;
  };

  it("mặc định: AI tắt, ngân sách 1 USD = 1.000.000 micro-USD", () => {
    const e = okEnv();
    expect(e.AI_ENABLED).toBe(false);
    expect(e.AI_FAKE_MODEL).toBe(false);
    expect(e.AI_DAILY_BUDGET_USD).toBe("1");
    expect(e.aiDailyBudgetMicroUsd).toBe(1_000_000);
    expect(e.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("AI_ENABLED nhận true / false, chuỗi rỗng coi như không đặt, giá trị lạ → lỗi", () => {
    expect(okEnv({ AI_ENABLED: "true" }).AI_ENABLED).toBe(true);
    expect(okEnv({ AI_ENABLED: "false" }).AI_ENABLED).toBe(false);
    expect(okEnv({ AI_ENABLED: "" }).AI_ENABLED).toBe(false);
    expect(errorsOf({ ...base, NODE_ENV: "development", AI_ENABLED: "yes" })[0]).toContain(
      "AI_ENABLED",
    );
  });

  it("ANTHROPIC_API_KEY rỗng coi như không đặt", () => {
    expect(okEnv({ ANTHROPIC_API_KEY: "" }).ANTHROPIC_API_KEY).toBeUndefined();
    expect(okEnv({ ANTHROPIC_API_KEY: "khoa-gia-lap" }).ANTHROPIC_API_KEY).toBe("khoa-gia-lap");
  });

  it("AI_DAILY_BUDGET_USD: 1, 0, 0.5, 12.25 hợp lệ và đổi sang micro-USD số nguyên", () => {
    expect(okEnv({ AI_DAILY_BUDGET_USD: "0" }).aiDailyBudgetMicroUsd).toBe(0);
    expect(okEnv({ AI_DAILY_BUDGET_USD: "0.5" }).aiDailyBudgetMicroUsd).toBe(500_000);
    expect(okEnv({ AI_DAILY_BUDGET_USD: "0.01" }).aiDailyBudgetMicroUsd).toBe(10_000);
    expect(okEnv({ AI_DAILY_BUDGET_USD: "12.25" }).aiDailyBudgetMicroUsd).toBe(12_250_000);
  });

  it("AI_DAILY_BUDGET_USD: 1.234, -1, abc → lỗi, thông báo không in giá trị đã nhập", () => {
    for (const bad of ["1.234", "-1", "abc", "1,5"]) {
      const errors = errorsOf({ ...base, NODE_ENV: "development", AI_DAILY_BUDGET_USD: bad });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("AI_DAILY_BUDGET_USD");
      expect(errors[0]).not.toContain(bad);
    }
  });

  it("lỗi env của chức năng AI không bao giờ in khoá API", () => {
    const key = "sk-ant-khong-duoc-in-ra";
    const errors = errorsOf({
      ...base,
      NODE_ENV: "development",
      ANTHROPIC_API_KEY: key,
      AI_ENABLED: "sai",
    });
    expect(errors.join("\n")).not.toContain(key);
  });

  it("AI_FAKE_MODEL chỉ bật được khi database kết thúc bằng _e2e", () => {
    expect(errorsOf({ ...base, NODE_ENV: "development", AI_FAKE_MODEL: "1" })[0]).toContain(
      "AI_FAKE_MODEL",
    );
    const e2e = parseEnv({
      ...base,
      DATABASE_URL: "mysql://u:p@localhost:3306/sports_facility_e2e",
      NODE_ENV: "development",
      AI_FAKE_MODEL: "1",
    });
    expect(e2e.ok && e2e.env.AI_FAKE_MODEL).toBe(true);
  });
});

describe("parseEnv – MCP server (bước 25, TC-061)", () => {
  const dev = (extra: Record<string, string | undefined> = {}) =>
    parseEnv({ ...base, NODE_ENV: "development", ...extra });

  it("MCP_ENABLED bỏ trống hoặc rỗng → false", () => {
    const empty = dev();
    expect(empty.ok && empty.env.MCP_ENABLED).toBe(false);
    const blank = dev({ MCP_ENABLED: "" });
    expect(blank.ok && blank.env.MCP_ENABLED).toBe(false);
  });

  it('chỉ nhận "true" / "false"; "1", "yes" → lỗi (không in giá trị)', () => {
    const on = dev({ MCP_ENABLED: "true" });
    const off = dev({ MCP_ENABLED: "false" });
    expect(on.ok && on.env.MCP_ENABLED).toBe(true);
    expect(off.ok && off.env.MCP_ENABLED).toBe(false);
    for (const bad of ["1", "yes"]) {
      const errors = errorsOf({ ...base, NODE_ENV: "development", MCP_ENABLED: bad });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("MCP_ENABLED");
      expect(errors[0]).not.toContain(`"${bad}"`);
    }
  });

  it("production + MCP_ENABLED=true cần WEB_URL https; http hoặc thiếu → lỗi khởi động", () => {
    const withHttp = errorsOf({
      ...production,
      MCP_ENABLED: "true",
      WEB_URL: "http://sfm.example",
    });
    expect(withHttp.some((e) => e.startsWith("WEB_URL"))).toBe(true);
    const missing = errorsOf({ ...production, MCP_ENABLED: "true" });
    expect(missing.some((e) => e.startsWith("WEB_URL"))).toBe(true);
    const ok = parseEnv({ ...production, MCP_ENABLED: "true", WEB_URL: "https://sfm.example" });
    expect(ok.ok && ok.env.MCP_ENABLED).toBe(true);
  });

  it("production + MCP_ENABLED=false (hoặc không đặt) không đòi WEB_URL", () => {
    expect(errorsOf({ ...production, MCP_ENABLED: "false" })).toEqual([]);
    expect(errorsOf(production)).toEqual([]);
  });
});

// TC-717: cấu hình Cloudinary (media-upload): đủ cả 3 biến hoặc không có biến nào
describe("parseEnv – Cloudinary (media-upload)", () => {
  const dev = { ...base, NODE_ENV: "development" };
  const keys = {
    CLOUDINARY_CLOUD_NAME: "demo-cloud",
    CLOUDINARY_API_KEY: "123456",
    CLOUDINARY_API_SECRET: "not-a-real-secret",
  };

  it("không có biến nào → hợp lệ (tải ảnh tắt), MEDIA_FOLDER mặc định theo NODE_ENV", () => {
    const r = parseEnv(dev);
    expect(r.ok).toBe(true);
    expect(r.ok && r.env.MEDIA_FOLDER).toBe("sfm/development");
    expect(r.ok && r.env.CLOUDINARY_API_KEY).toBeUndefined();
  });

  it("chuỗi rỗng coi như không đặt (.env.example để trống)", () => {
    const r = parseEnv({
      ...dev,
      CLOUDINARY_CLOUD_NAME: "",
      CLOUDINARY_API_KEY: "",
      CLOUDINARY_API_SECRET: "",
      MEDIA_FOLDER: "",
    });
    expect(r.ok).toBe(true);
  });

  it("đủ 3 biến → hợp lệ; MEDIA_FOLDER đặt rõ thì dùng", () => {
    const r = parseEnv({ ...dev, ...keys, MEDIA_FOLDER: "sfm/demo" });
    expect(r.ok && r.env.MEDIA_FOLDER).toBe("sfm/demo");
  });

  it.each([
    ["chỉ có tên cloud", { CLOUDINARY_CLOUD_NAME: keys.CLOUDINARY_CLOUD_NAME }],
    ["thiếu secret", { ...keys, CLOUDINARY_API_SECRET: undefined }],
    ["chỉ có key", { CLOUDINARY_API_KEY: keys.CLOUDINARY_API_KEY }],
  ])("thiếu một phần (%s) → lỗi cấu hình, không in giá trị", (_name, partial) => {
    const errors = errorsOf({ ...dev, ...partial });
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join("\n")).toContain("CLOUDINARY_");
    expect(errors.join("\n")).not.toContain(keys.CLOUDINARY_API_SECRET);
    expect(errors.join("\n")).not.toContain(keys.CLOUDINARY_API_KEY);
  });

  it("thiếu một phần cũng bị chặn ở production", () => {
    expect(errorsOf({ ...production, CLOUDINARY_CLOUD_NAME: "demo" }).join("\n")).toContain(
      "CLOUDINARY_",
    );
  });

  it("tên cloud sai định dạng và MEDIA_FOLDER sai → lỗi", () => {
    expect(errorsOf({ ...dev, ...keys, CLOUDINARY_CLOUD_NAME: "A/b c" }).join()).toContain(
      "CLOUDINARY_CLOUD_NAME",
    );
    expect(errorsOf({ ...dev, MEDIA_FOLDER: "../x" }).join()).toContain("MEDIA_FOLDER");
  });
});
