import { describe, expect, it } from "vitest";
import { seedPolicy } from "./seedPolicy";

// H-1: seed tạo tài khoản demo với mật khẩu công khai (Demo@12345) → không được chạy nhầm trên production.

describe("seedPolicy", () => {
  it("production → từ chối", () => {
    const policy = seedPolicy({ NODE_ENV: "production" });
    expect(policy.allowed).toBe(false);
  });

  it("production + ALLOW_DEMO_SEED=true (demo công khai) → cho chạy, không in mật khẩu", () => {
    expect(seedPolicy({ NODE_ENV: "production", ALLOW_DEMO_SEED: "true" })).toEqual({
      allowed: true,
      printPassword: false,
    });
  });

  it.each(["1", "TRUE", "yes", ""])("ALLOW_DEMO_SEED=%s không được tính là đồng ý", (value) => {
    expect(seedPolicy({ NODE_ENV: "production", ALLOW_DEMO_SEED: value }).allowed).toBe(false);
  });

  it("development → cho chạy và in mật khẩu demo", () => {
    expect(seedPolicy({ NODE_ENV: "development" })).toEqual({ allowed: true, printPassword: true });
  });

  it.each([undefined, "test"])(
    "NODE_ENV=%s (ví dụ CI) → cho chạy, không in mật khẩu",
    (NODE_ENV) => {
      expect(seedPolicy({ NODE_ENV })).toEqual({ allowed: true, printPassword: false });
    },
  );
});
