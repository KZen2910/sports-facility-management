import { describe, expect, it } from "vitest";
import { Prisma } from "../src/generated/prisma/client";
import { assertSeedDuration, nextTodaySlot } from "./seedBookings";

// BE-10, Q-QA-10: đơn seed "hôm nay" bắt đầu ở mốc 30 phút kế tiếp sau now + 2 giờ, dài 60 phút.

const HOURS = { openTime: "06:00", closeTime: "23:00" };
// Thường 120.000 ₫/giờ tới 17:00, cao điểm 180.000 ₫/giờ tới 23:00 (phút trong ngày)
const RULES = [
  { start: 360, end: 1020, pricePerHour: new Prisma.Decimal(120_000) },
  { start: 1020, end: 1380, pricePerHour: new Prisma.Decimal(180_000) },
];
// Giờ VN ngày 11/11/2026 → Date UTC
const vn = (hh: number, mm = 0, ss = 0, ms = 0) =>
  new Date(Date.UTC(2026, 10, 11, hh - 7, mm, ss, ms));

describe("nextTodaySlot", () => {
  it("làm tròn lên mốc 30 phút sau now + 2 giờ", () => {
    const r = nextTodaySlot(vn(14, 10), HOURS, RULES);
    expect(r).toMatchObject({ ok: true, startAt: vn(16, 30), endAt: vn(17, 30) });
    // 16:30–17:00 @120k + 17:00–17:30 @180k = 150.000
    if (r.ok) expect(r.totalPrice.toString()).toBe("150000");
  });

  it("now + 2 giờ đúng mốc → lấy chính mốc đó; lệch 1 ms → mốc kế tiếp", () => {
    expect(nextTodaySlot(vn(14, 0), HOURS, RULES)).toMatchObject({ ok: true, startAt: vn(16) });
    expect(nextTodaySlot(vn(14, 0, 0, 1), HOURS, RULES)).toMatchObject({
      ok: true,
      startAt: vn(16, 30),
    });
  });

  it("kết thúc đúng giờ đóng cửa vẫn tạo; vượt giờ đóng cửa → bỏ", () => {
    expect(nextTodaySlot(vn(20, 0), HOURS, RULES)).toMatchObject({ ok: true, startAt: vn(22) });
    expect(nextTodaySlot(vn(20, 1), HOURS, RULES)).toEqual({
      ok: false,
      reason: "vượt giờ đóng cửa",
    });
  });

  it("trước giờ mở cửa → bỏ", () => {
    expect(nextTodaySlot(vn(2, 0), HOURS, RULES)).toEqual({
      ok: false,
      reason: "trước giờ mở cửa",
    });
  });

  it("rơi sang ngày VN hôm sau → bỏ", () => {
    expect(nextTodaySlot(vn(22, 10), { openTime: "00:00", closeTime: "24:00" }, RULES)).toEqual({
      ok: false,
      reason: "sang ngày hôm sau",
    });
  });

  it("khung không được bảng giá phủ kín → bỏ", () => {
    expect(nextTodaySlot(vn(14, 10), HOURS, [RULES[0]!])).toEqual({
      ok: false,
      reason: "khung chưa có giá",
    });
  });
});

// my-account Q-QA-05: đơn seed tự kiểm thời lượng ≤ 240 phút
describe("assertSeedDuration", () => {
  it("60 và 240 phút hợp lệ; 241 phút, 0 phút, âm → lỗi", () => {
    expect(() => assertSeedDuration("a", vn(10), vn(11))).not.toThrow();
    expect(() => assertSeedDuration("a", vn(10), vn(14))).not.toThrow();
    expect(() => assertSeedDuration("a", vn(10), vn(14, 1))).toThrow(/240/);
    expect(() => assertSeedDuration("a", vn(10), vn(10))).toThrow();
    expect(() => assertSeedDuration("a", vn(11), vn(10))).toThrow();
  });
});
