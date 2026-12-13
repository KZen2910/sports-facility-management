import { describe, expect, it } from "vitest";
import { accountLoginUrl } from "./login-url";

describe("accountLoginUrl (AC-01.7, AC-05.3)", () => {
  it("quay về đúng tab đang mở", () => {
    expect(accountLoginUrl("/account/ai")).toBe("/login?next=%2Faccount%2Fai");
    expect(accountLoginUrl("/account/sessions")).toBe("/login?next=%2Faccount%2Fsessions");
  });

  it("đường dẫn ngoài /account hoặc không có → tab mặc định", () => {
    expect(accountLoginUrl(null)).toBe("/login?next=%2Faccount%2Fprofile");
    expect(accountLoginUrl("/admin")).toBe("/login?next=%2Faccount%2Fprofile");
  });
});
