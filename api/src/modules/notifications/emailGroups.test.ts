import { describe, expect, it } from "vitest";
import { EMAIL_GROUP_OF, OPTIONAL_GROUP_COLUMN, isOptedOut, isOptionalGroup } from "./emailGroups";
import type { EmailKind } from "./events";

// account-tabs TC-924, TC-926: nhóm email và quyết định bỏ thư theo tuỳ chọn.
const ALL_OFF = { bookingConfirmation: false, selfCancellation: false };
const KINDS = Object.keys(EMAIL_GROUP_OF) as EmailKind[];

describe("EMAIL_GROUP_OF / isOptedOut", () => {
  it("có đủ 10 loại email (8 đặt sân + 2 thư bảo mật)", () => {
    expect(KINDS).toHaveLength(10);
  });

  it("tắt mọi nhóm: N1, N2 bị bỏ; N3 (Quản lý gây ra) vẫn gửi", () => {
    const skipped = KINDS.filter((k) => isOptedOut(k, ALL_OFF)).sort();
    expect(skipped).toEqual([
      "BOOKING_CANCELLED_BY_CUSTOMER",
      "BOOKING_CONFIRMED",
      "SERIES_CANCELLED_BY_CUSTOMER",
      "SERIES_CONFIRMED",
    ]);
    // Thư bảo mật (OTP, đã đổi mật khẩu) luôn gửi (forgot-password-otp TC-1052)
    for (const k of ["PASSWORD_RESET_CODE", "PASSWORD_CHANGED"] as const) {
      expect(isOptedOut(k, ALL_OFF)).toBe(false);
    }
    for (const k of [
      "BOOKING_CANCELLED_BY_ADMIN",
      "SERIES_CANCELLED_BY_ADMIN",
      "BOOKING_RESCHEDULED",
      "CUSTOMER_BOOKINGS_CANCELLED",
    ] as const) {
      expect(isOptedOut(k, ALL_OFF)).toBe(false);
    }
  });

  it("mỗi nhóm tắt độc lập; prefs null / thiếu → gửi", () => {
    expect(isOptedOut("BOOKING_CONFIRMED", { bookingConfirmation: false })).toBe(true);
    expect(isOptedOut("BOOKING_CANCELLED_BY_CUSTOMER", { bookingConfirmation: false })).toBe(false);
    expect(isOptedOut("BOOKING_CONFIRMED", { selfCancellation: false })).toBe(false);
    for (const prefs of [null, undefined, {}]) {
      for (const k of KINDS) expect(isOptedOut(k, prefs)).toBe(false);
    }
  });

  it("nhóm venueChanges là bắt buộc (không có cột)", () => {
    expect(isOptionalGroup("venueChanges")).toBe(false);
    expect(Object.keys(OPTIONAL_GROUP_COLUMN)).toEqual(["bookingConfirmation", "selfCancellation"]);
  });
});
