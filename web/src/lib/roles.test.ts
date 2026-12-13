import { describe, expect, it } from "vitest";
import { canAccess, defaultPathFor, safeNext, type Role } from "./roles";

describe("defaultPathFor (TC-225, BR-11)", () => {
  it.each<[Role, string]>([
    ["CUSTOMER", "/"],
    ["STAFF", "/staff"],
    ["ADMIN", "/admin"],
  ])("%s → %s", (role, path) => {
    expect(defaultPathFor(role)).toBe(path);
  });
});

describe("canAccess (TC-222, BR-15)", () => {
  const paths = [
    "/",
    "/venues",
    "/venues/san-abc",
    "/login",
    "/register",
    "/account",
    "/account/bookings",
    "/account/profile",
    "/account/notifications",
    "/booking/new",
    "/staff",
    "/staff/tasks",
    "/admin",
    "/admin/pricing",
  ] as const;

  // true = vào được. Thứ tự cột: chưa đăng nhập, CUSTOMER, STAFF, ADMIN.
  const matrix: Record<(typeof paths)[number], [boolean, boolean, boolean, boolean]> = {
    "/": [true, true, true, true],
    "/venues": [true, true, true, true],
    "/venues/san-abc": [true, true, true, true],
    "/login": [true, true, true, true],
    "/register": [true, true, true, true],
    "/account": [false, true, true, true],
    "/account/bookings": [false, true, false, false],
    "/account/profile": [false, true, true, true],
    "/account/notifications": [false, true, false, false],
    "/booking/new": [false, true, false, false],
    "/staff": [false, false, true, true],
    "/staff/tasks": [false, false, true, true],
    "/admin": [false, false, false, true],
    "/admin/pricing": [false, false, false, true],
  };

  const roles: Array<Role | null> = [null, "CUSTOMER", "STAFF", "ADMIN"];

  for (const path of paths) {
    roles.forEach((role, i) => {
      const expected = matrix[path][i];
      it(`${role ?? "khách vãng lai"} ${expected ? "vào được" : "bị chặn"} ${path}`, () => {
        expect(canAccess(role, path)).toBe(expected);
      });
    });
  }

  it("so khớp theo đoạn đường dẫn, không theo tiền tố chuỗi", () => {
    expect(canAccess(null, "/administrator")).toBe(true);
    expect(canAccess("CUSTOMER", "/admin/")).toBe(false);
  });
});

describe("safeNext (TC-223, BR-12)", () => {
  it("giữ đường dẫn nội bộ đúng quyền, kèm query", () => {
    expect(safeNext("/booking/new", "CUSTOMER")).toBe("/booking/new");
    expect(safeNext("/booking/new?courtId=1", "CUSTOMER")).toBe("/booking/new?courtId=1");
    expect(safeNext("/staff/tasks", "ADMIN")).toBe("/staff/tasks");
    expect(safeNext("/venues/san-abc", "STAFF")).toBe("/venues/san-abc");
  });

  it.each([
    "//evil.com",
    "/\\evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "evil.com",
    "",
    "/%2F%2Fevil.com",
    "/%5Cevil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "/login",
    "/register?next=/admin",
  ])("trả trang mặc định cho %j", (next) => {
    expect(safeNext(next, "CUSTOMER")).toBe("/");
    expect(safeNext(next, "ADMIN")).toBe("/admin");
  });

  it("bỏ next khi vai trò không được vào (TC-224)", () => {
    expect(safeNext("/admin", "CUSTOMER")).toBe("/");
    expect(safeNext("/admin", "STAFF")).toBe("/staff");
    expect(safeNext("/booking/new", "ADMIN")).toBe("/admin");
    expect(safeNext("/account/bookings", "STAFF")).toBe("/staff");
  });

  it("THẤP-4: kiểm tra quyền và trang /login, /register trên đường dẫn đã giải mã", () => {
    expect(safeNext("/%61dmin", "CUSTOMER")).toBe("/");
    expect(safeNext("/%61dmin/pricing", "STAFF")).toBe("/staff");
    expect(safeNext("/%73taff", "CUSTOMER")).toBe("/");
    expect(safeNext("/%6Cogin", "CUSTOMER")).toBe("/");
    expect(safeNext("/%72egister", "ADMIN")).toBe("/admin");
    // Đúng quyền thì vẫn giữ nguyên chuỗi gốc
    expect(safeNext("/%61dmin", "ADMIN")).toBe("/%61dmin");
  });

  it("forgot-password-otp: không chuyển người dùng về /forgot-password sau khi đăng nhập", () => {
    expect(safeNext("/forgot-password", "CUSTOMER")).toBe("/");
    expect(safeNext("/forgot-password?x=1", "ADMIN")).toBe("/admin");
    expect(safeNext("/%66orgot-password", "STAFF")).toBe("/staff");
    expect(canAccess(null, "/forgot-password")).toBe(true);
  });

  it("không có next → trang mặc định", () => {
    expect(safeNext(null, "STAFF")).toBe("/staff");
    expect(safeNext(undefined, "CUSTOMER")).toBe("/");
  });
});
