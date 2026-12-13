import { describe, expect, it } from "vitest";
import { isCurrentUser, withProfileDefaults, type CurrentUser } from "./types";

const base = { id: 1, name: "An", email: "a@x.vn", phone: null, role: "CUSTOMER" } as const;

describe("isCurrentUser (account-tabs 4.2)", () => {
  it("nhận đủ 4 trường mới", () => {
    expect(
      isCurrentUser({
        ...base,
        birthDate: "2000-02-29",
        gender: "MALE",
        avatarUrl: null,
        coverUrl: null,
      }),
    ).toBe(true);
  });

  it("nhận bản API cũ thiếu 4 trường (deploy lệch), withProfileDefaults điền null", () => {
    expect(isCurrentUser(base)).toBe(true);
    const filled = withProfileDefaults(base as unknown as CurrentUser);
    expect(filled).toMatchObject({
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    });
  });

  it.each([
    { ...base, gender: "ROBOT" },
    { ...base, birthDate: 5 },
    { ...base, avatarUrl: 1 },
    { ...base, role: "OWNER" },
  ])("từ chối dữ liệu sai kiểu %#", (value) => {
    expect(isCurrentUser(value)).toBe(false);
  });
});
