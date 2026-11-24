import { describe, expect, it } from "vitest";
import { Role } from "../generated/prisma/enums";
import { emailSet, isDemoAccount } from "./demoViewer";
import { SEED_ACCOUNT_EMAILS } from "./seedAccounts";

// people H-1 (review bảo mật 2026-11-24): một nguồn sự thật cho "tài khoản demo".
const seed = emailSet(SEED_ACCOUNT_EMAILS);
const demoOn = emailSet(["admin@demo.local", "customer@demo.local"]);

describe("isDemoAccount", () => {
  it("chế độ demo tắt (danh sách rỗng) → không ai là demo, kể cả seed STAFF / ADMIN", () => {
    for (const role of [Role.ADMIN, Role.STAFF, Role.CUSTOMER]) {
      expect(isDemoAccount({ email: "staff2@demo.local", role }, emailSet([" ", ""]), seed)).toBe(
        false,
      );
    }
  });

  it("people H-1: staff2@demo.local là demo khi chế độ demo bật dù không có trong DEMO_READONLY_EMAILS", () => {
    expect(isDemoAccount({ email: "staff2@demo.local", role: Role.STAFF }, demoOn, seed)).toBe(
      true,
    );
    expect(isDemoAccount({ email: "STAFF@demo.local", role: Role.STAFF }, demoOn, seed)).toBe(true);
  });

  it("email trong DEMO_READONLY_EMAILS → demo với mọi vai trò", () => {
    expect(isDemoAccount({ email: "Customer@demo.local", role: Role.CUSTOMER }, demoOn, seed)).toBe(
      true,
    );
  });

  it("khách seed ngoài danh sách không tự thành demo; tài khoản thật không phải demo", () => {
    expect(isDemoAccount({ email: "khach2@demo.local", role: Role.CUSTOMER }, demoOn, seed)).toBe(
      false,
    );
    expect(isDemoAccount({ email: "nv@gmail.com", role: Role.STAFF }, demoOn, seed)).toBe(false);
    expect(isDemoAccount({ email: "ql@gmail.com", role: Role.ADMIN }, demoOn, seed)).toBe(false);
  });

  it("email seed nhưng vai trò trong DB là CUSTOMER (người lạ đăng ký trước khi seed) → không tự thành demo", () => {
    expect(isDemoAccount({ email: "staff2@demo.local", role: Role.CUSTOMER }, demoOn, seed)).toBe(
      false,
    );
  });
});
