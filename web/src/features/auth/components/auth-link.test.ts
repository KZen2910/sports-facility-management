import { describe, expect, it } from "vitest";
import { authLink, loginLinkFrom, readNext } from "./auth-link";

describe("authLink (Q-QA-11, TC-201)", () => {
  it("giữ next khi chuyển giữa /login và /register", () => {
    expect(authLink("/register", "/booking/new?courtId=1")).toBe(
      "/register?next=%2Fbooking%2Fnew%3FcourtId%3D1",
    );
    expect(authLink("/login", null)).toBe("/login");
  });
});

describe("readNext", () => {
  it("lấy giá trị đầu tiên, rỗng thì null", () => {
    expect(readNext("/staff")).toBe("/staff");
    expect(readNext(["/a", "/b"])).toBe("/a");
    expect(readNext("")).toBeNull();
    expect(readNext(undefined)).toBeNull();
  });
});

describe("loginLinkFrom – nút Đăng nhập trên thanh điều hướng", () => {
  it("mang theo trang đang xem", () => {
    expect(loginLinkFrom("/venues/san-abc")).toBe("/login?next=%2Fvenues%2Fsan-abc");
  });

  it.each([null, "/", "/login", "/register", "/login/x"])("không thêm next cho %j", (path) => {
    expect(loginLinkFrom(path)).toBe("/login");
  });
});
