import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { baoGia } from "./bao-gia";
import { gioBatDau, gioKetThuc, ngaySearch, thoiLuong } from "./schemas";

// TC-005, TC-006: Zod của tham số tool, tính theo NGÀY VN (không theo UTC).
const ok = (schema: z.ZodType, v: unknown) => schema.safeParse(v).success;
const messageOf = (schema: z.ZodType, v: unknown): string =>
  (schema.safeParse(v).error?.issues ?? []).map((i) => i.message).join(" | ");

afterEach(() => {
  vi.useRealTimers();
  delete process.env["TZ"];
});

describe.each(["UTC", "America/New_York"])("TC-005 ngày tra cứu (TZ=%s)", (tz) => {
  beforeEach(() => {
    process.env["TZ"] = tz;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T07:05:00.000Z")); // 14:05 giờ VN
  });

  it("hôm nay OK, +13 OK, +14 lỗi, hôm qua lỗi", () => {
    expect(ok(ngaySearch, "2026-12-10")).toBe(true);
    expect(ok(ngaySearch, "2026-12-23")).toBe(true);
    expect(ok(ngaySearch, "2026-12-24")).toBe(false);
    expect(ok(ngaySearch, "2026-12-09")).toBe(false);
    expect(messageOf(ngaySearch, "2026-12-24")).toContain("13 ngày");
  });

  it("ngày không có thật hoặc sai dạng → lỗi", () => {
    expect(ok(ngaySearch, "2026-02-30")).toBe(false);
    expect(ok(ngaySearch, "10/12/2026")).toBe(false);
    expect(ok(ngaySearch, "2026-12-1")).toBe(false);
    expect(ok(ngaySearch, 20261210)).toBe(false);
  });

  it("00:30 giờ VN (17:30 UTC hôm trước): 'hôm nay' là ngày VN", () => {
    vi.setSystemTime(new Date("2026-12-09T17:30:00.000Z")); // 00:30 ngày 10/12 giờ VN
    expect(ok(ngaySearch, "2026-12-10")).toBe(true);
    expect(ok(ngaySearch, "2026-12-09")).toBe(false);
    expect(ok(ngaySearch, "2026-12-23")).toBe(true);
    expect(ok(ngaySearch, "2026-12-24")).toBe(false);
  });
});

describe("TC-006 thời lượng và giờ", () => {
  it("thoi_luong_phut: 30 lỗi, 60 / 90 / 240 OK, 270 lỗi, 75 lỗi, 0 lỗi, số lẻ lỗi", () => {
    for (const bad of [30, 270, 75, 0, 61.5, -60])
      expect(ok(thoiLuong, bad), String(bad)).toBe(false);
    for (const good of [60, 90, 120, 150, 180, 210, 240]) expect(ok(thoiLuong, good)).toBe(true);
    expect(ok(thoiLuong, "60")).toBe(false);
  });

  it("thông báo lỗi nêu rõ giới hạn 1–4 giờ và mốc 30 phút (tiếng Việt)", () => {
    const m = messageOf(thoiLuong, 30);
    expect(m).toContain("60");
    expect(m).toContain("240");
    expect(m).toContain("30 phút");
  });

  it("gio_bat_dau: 18:15 lỗi, 18:30 OK, 24:00 lỗi, 25:00 lỗi, 6:00 lỗi", () => {
    expect(ok(gioBatDau, "18:15")).toBe(false);
    expect(ok(gioBatDau, "18:30")).toBe(true);
    expect(ok(gioBatDau, "00:00")).toBe(true);
    expect(ok(gioBatDau, "23:30")).toBe(true);
    expect(ok(gioBatDau, "24:00")).toBe(false);
    expect(ok(gioBatDau, "25:00")).toBe(false);
    expect(ok(gioBatDau, "6:00")).toBe(false);
    expect(messageOf(gioBatDau, "18:15")).toContain("30 phút");
  });

  it("gio_ket_thuc: 24:00 OK (nửa đêm, ADR-0004), 24:30 lỗi, 20:15 lỗi", () => {
    expect(ok(gioKetThuc, "24:00")).toBe(true);
    expect(ok(gioKetThuc, "20:00")).toBe(true);
    expect(ok(gioKetThuc, "24:30")).toBe(false);
    expect(ok(gioKetThuc, "20:15")).toBe(false);
  });

  it("bao_gia: giờ kết thúc phải sau giờ bắt đầu", () => {
    const base = { court_id: 1, ngay: "2026-12-11" };
    expect(ok(baoGia.input, { ...base, gio_bat_dau: "18:00", gio_ket_thuc: "18:00" })).toBe(false);
    expect(ok(baoGia.input, { ...base, gio_bat_dau: "20:00", gio_ket_thuc: "19:00" })).toBe(false);
    expect(ok(baoGia.input, { ...base, gio_bat_dau: "23:00", gio_ket_thuc: "24:00" })).toBe(true);
  });
});
