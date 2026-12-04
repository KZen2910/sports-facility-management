import { describe, expect, it } from "vitest";
import { makeAvailability, makeCells } from "@/features/browse/availability-fixtures";
import type { CellStatus } from "@/features/browse/types";
import { detectLostSelection, lostMessage } from "./detect-lost-selection";

// realtime-slots TC-K01..K06: giờ đang chọn bị mất do lưới đổi (hàm thuần, bảng).

const D = "2026-12-12";
const grid = (override: Record<string, CellStatus> = {}, id = 5) =>
  makeAvailability(D, [{ id, cells: makeCells(override) }]);
const sel = { courtId: 5, date: D, start: "18:00" as string | null, duration: 90 };

describe("realtime-slots detectLostSelection", () => {
  it("TC-K01: mất một phần (19:00 bị đặt) → lost BOOKED, giữ thời lượng 90, không rút còn 60", () => {
    const lost = detectLostSelection(
      grid(),
      grid({ "19:00": "BOOKED", "19:30": "BOOKED" }),
      sel,
      false,
    );
    expect(lost).toEqual({ courtId: 5, date: D, start: "18:00", duration: 90, reason: "BOOKED" });
  });

  it.each([
    ["mất toàn bộ", { "18:00": "BOOKED", "18:30": "BOOKED", "19:00": "BOOKED" }],
    ["chỉ ô đầu", { "18:00": "BOOKED" }],
    ["chỉ ô cuối", { "19:00": "BOOKED" }],
  ] as const)("TC-K02: %s → lost, giữ sân / ngày / thời lượng", (_name, override) => {
    const lost = detectLostSelection(grid(), grid(override), sel, false);
    expect(lost).toMatchObject({ courtId: 5, date: D, start: "18:00", duration: 90 });
  });

  it("TC-K03: khung liền kề (19:30–20:30) không chạm khoảng 18:00–19:30 → không mất", () => {
    expect(
      detectLostSelection(grid(), grid({ "19:30": "BOOKED", "20:00": "BOOKED" }), sel, false),
    ).toBeNull();
  });

  it.each([
    ["ô BOOKED", { "18:00": "BOOKED" }, "BOOKED", "vừa được đặt"],
    ["ô UNAVAILABLE (Nghỉ)", { "18:30": "UNAVAILABLE" }, "UNAVAILABLE", "không còn nhận đặt"],
    ["ô PAST", { "18:00": "PAST" }, "PAST", null],
    [
      "nhiều ô: lấy ô không Trống ĐẦU TIÊN",
      { "18:30": "UNAVAILABLE", "19:00": "BOOKED" },
      "UNAVAILABLE",
      "không còn nhận đặt",
    ],
    [
      "nhiều ô: đầu là BOOKED",
      { "18:00": "BOOKED", "18:30": "UNAVAILABLE" },
      "BOOKED",
      "vừa được đặt",
    ],
  ] as const)("TC-K04: %s", (_name, override, reason, phrase) => {
    const lost = detectLostSelection(grid(), grid(override), sel, false);
    expect(lost?.reason).toBe(reason);
    const message = lost ? lostMessage(lost) : "";
    if (phrase) {
      expect(message).toBe(`Khung giờ 18:00 – 19:30 ${phrase}. Vui lòng chọn giờ khác`);
    } else {
      expect(message).toBe("Giờ này đã qua, vui lòng chọn giờ khác");
    }
  });

  it("TC-K04: sân biến mất khỏi lưới (ngừng) → 'không còn nhận đặt'", () => {
    const lost = detectLostSelection(grid(), grid({}, 6), sel, false);
    expect(lost?.reason).toBe("UNAVAILABLE");
  });

  it("TC-K04: ô biến mất khỏi lưới (giờ mở cửa thu hẹp) → 'không còn nhận đặt'", () => {
    const shorter = makeAvailability(D, [{ id: 5, cells: makeCells({}, 24) }]); // tới 17:30
    expect(detectLostSelection(grid(), shorter, sel, false)?.reason).toBe("UNAVAILABLE");
  });

  it("TC-K05 (phần hàm thuần): lưới trước đã không hợp lệ cho lựa chọn → không phải 'vừa mất'", () => {
    expect(
      detectLostSelection(grid({ "18:30": "BOOKED" }), grid({ "18:30": "BOOKED" }), sel, false),
    ).toBeNull();
  });

  it("khác ngày, chưa chọn giờ, chưa chọn sân → không xét", () => {
    const other = { ...sel, date: "2026-12-13" };
    expect(detectLostSelection(grid(), grid({ "18:00": "BOOKED" }), other, false)).toBeNull();
    expect(
      detectLostSelection(grid(), grid({ "18:00": "BOOKED" }), { ...sel, start: null }, false),
    ).toBeNull();
    expect(
      detectLostSelection(grid(), grid({ "18:00": "BOOKED" }), { ...sel, courtId: null }, false),
    ).toBeNull();
  });

  it("hold (đang gửi / chờ Thử lại): không bao giờ mất", () => {
    expect(detectLostSelection(grid(), grid({ "18:00": "BOOKED" }), sel, true)).toBeNull();
    expect(detectLostSelection(null, grid({ "18:00": "BOOKED" }), sel, true)).toBeNull();
  });

  it("TC-K06: lần nạp đầu — (a) ô bắt đầu BOOKED → lost; (b) giờ sai khác không thông báo", () => {
    expect(detectLostSelection(null, grid({ "18:00": "BOOKED" }), sel, false)?.reason).toBe(
      "BOOKED",
    );
    // (b) ô bắt đầu Trống nhưng ô sau Đã đặt (khoảng không đủ): chuẩn hoá như cũ, không thông báo
    expect(detectLostSelection(null, grid({ "19:00": "BOOKED" }), sel, false)).toBeNull();
    // (b) quá khứ / ngoài giờ mở cửa
    expect(detectLostSelection(null, grid({ "18:00": "PAST" }), sel, false)).toBeNull();
    expect(detectLostSelection(null, grid(), { ...sel, start: "23:00" }, false)).toBeNull();
  });

  it("câu thông báo cho khoảng 60 phút", () => {
    expect(
      lostMessage({ courtId: 5, date: D, start: "17:30", duration: 60, reason: "BOOKED" }),
    ).toBe("Khung giờ 17:30 – 18:30 vừa được đặt. Vui lòng chọn giờ khác");
  });
});
