import { describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { NOT_DEMO } from "../../lib/demoViewer";
import { conversationScopeWhere, isOnDuty } from "./chat.scope";

// live-chat: giờ trực và phạm vi (TC-031, 032, 033; design 2.2)
const vn = (hhmm: string) => new Date(`2026-12-01T${hhmm}:00+07:00`);
const day = { openTime: "06:00", closeTime: "23:00" };
const full = { openTime: "00:00", closeTime: "24:00" };

describe("isOnDuty", () => {
  it("live-chat TC-031: khoảng nửa mở [06:00, 23:00)", () => {
    expect(isOnDuty(day, vn("05:59"))).toBe(false);
    expect(isOnDuty(day, vn("06:00"))).toBe(true);
    expect(isOnDuty(day, vn("22:59"))).toBe(true);
    expect(isOnDuty(day, vn("23:00"))).toBe(false);
    expect(isOnDuty(day, vn("23:15"))).toBe(false);
  });

  it("live-chat TC-032: cụm 00:00–24:00 luôn trong giờ trực", () => {
    for (const t of ["00:00", "12:00", "23:59"]) expect(isOnDuty(full, vn(t))).toBe(true);
  });

  it("live-chat TC-033: tính theo giờ VN, không theo múi giờ máy chủ", () => {
    expect(isOnDuty(day, new Date("2026-12-01T16:30:00.000Z"))).toBe(false); // 23:30 VN
    expect(isOnDuty(day, new Date("2026-12-01T23:30:00.000Z"))).toBe(true); // 06:30 VN hôm sau
  });
});

describe("conversationScopeWhere", () => {
  it("khách: customerId; Quản lý: không giới hạn; nhân viên: staff_venues", () => {
    expect(conversationScopeWhere({ userId: 5, role: Role.CUSTOMER }, NOT_DEMO)).toEqual({
      customerId: 5,
    });
    expect(conversationScopeWhere({ userId: 5, role: Role.ADMIN }, NOT_DEMO)).toEqual({});
    expect(conversationScopeWhere({ userId: 5, role: Role.STAFF }, NOT_DEMO)).toEqual({
      venue: { staff: { some: { userId: 5 } } },
    });
  });

  it("viewer demo: thêm điều kiện chỉ khách seed (TQ-1); khách tự xem cuộc mình không đổi", () => {
    const demo = { isDemo: true, seedUserIds: new Set([7, 8]) };
    expect(conversationScopeWhere({ userId: 1, role: Role.ADMIN }, demo)).toEqual({
      customerId: { in: [7, 8] },
    });
    expect(conversationScopeWhere({ userId: 1, role: Role.STAFF }, demo)).toMatchObject({
      customerId: { in: [7, 8] },
      venue: { staff: { some: { userId: 1 } } },
    });
    expect(conversationScopeWhere({ userId: 7, role: Role.CUSTOMER }, demo)).toEqual({
      customerId: 7,
    });
  });
});
