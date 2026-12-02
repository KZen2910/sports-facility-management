import { describe, expect, it } from "vitest";
import { canAccess, ROLES } from "@/lib/roles";
import { menuItemsFor } from "./nav";
import { isCurrentUser } from "./types";

const labels = (role: (typeof ROLES)[number]) => menuItemsFor(role).map((i) => i.label);

describe("menuItemsFor (TC-217)", () => {
  it("menu đúng theo vai trò", () => {
    expect(labels("CUSTOMER")).toEqual(["Đơn của tôi", "Hồ sơ"]);
    expect(labels("STAFF")).toEqual([
      "Lịch sân hôm nay",
      "Hộp thư",
      "Quét mã check-in",
      "Việc của tôi",
      "Hồ sơ",
    ]);
    expect(labels("ADMIN")).toEqual([
      "Tổng quan",
      "Lịch sân hôm nay",
      "Hộp thư",
      "Quét mã check-in",
      "Việc của tôi",
      "Hồ sơ",
    ]);
  });

  it.each(ROLES)("%s chỉ thấy link vào được (BR-15)", (role) => {
    for (const item of menuItemsFor(role)) expect(canAccess(role, item.href)).toBe(true);
  });
});

describe("isCurrentUser", () => {
  const user = { id: 1, name: "A", email: "a@b.c", phone: null, role: "CUSTOMER" };

  it("nhận đúng dạng API trả về", () => {
    expect(isCurrentUser(user)).toBe(true);
    expect(isCurrentUser({ ...user, phone: "0912345678" })).toBe(true);
  });

  it("từ chối dữ liệu sai dạng hoặc vai trò lạ", () => {
    expect(isCurrentUser(null)).toBe(false);
    expect(isCurrentUser({ ...user, role: "ROOT" })).toBe(false);
    expect(isCurrentUser({ ...user, id: "1" })).toBe(false);
  });
});
