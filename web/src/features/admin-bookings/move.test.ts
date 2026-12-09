import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { calBooking, calCourt, calendar } from "./fixtures";
import {
  canDropOn,
  cellId,
  draggableId,
  findBlock,
  isSlotSelectable,
  moveBlock,
  moveSummaryText,
  moveToastText,
  parseCellId,
  parseDraggableId,
  priceChangeText,
  priceDiffers,
  slotLabel,
  targetStartAt,
  undoToastText,
  whenText,
} from "./move";

// admin-calendar-dnd TC-128 (múi giờ), TC-129 (canDropOn), TC-130 (toast, giá), TC-163 (định dạng
// qua lib/format). Chạy cả `TZ=America/Los_Angeles npx vitest run move` – các hàm không đọc TZ máy.

const NOW = Date.parse("2026-11-23T02:00:00.000Z"); // 09:00 Thứ Hai 23/11/2026 VN
const BOOKING = { courtId: 5, sportId: 2, startAt: "2026-11-28T11:00:00.000Z" }; // Thứ Bảy 18:00 VN
const court = (overrides: Partial<{ id: number; sportId: number; isActive: boolean }> = {}) => ({
  id: 6,
  sportId: 2,
  isActive: true,
  ...overrides,
});
const can = (args: {
  court?: ReturnType<typeof court>;
  date?: string;
  now?: number;
  booking?: typeof BOOKING;
}) =>
  canDropOn({
    booking: args.booking ?? BOOKING,
    court: args.court ?? court(),
    date: args.date ?? "2026-11-30",
    now: args.now ?? NOW,
  });

/** formatVnd dùng U+00A0 trước "₫". */
const vnd = (text: string) => text.replaceAll(" ₫", " ₫");

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe("TC-128 targetStartAt", () => {
  it.each(["UTC", "America/Los_Angeles", "Asia/Ho_Chi_Minh", "Pacific/Kiritimati"])(
    "giữ 18:00 giờ VN, đổi sang ngày mới, TZ máy %s",
    (tz) => {
      process.env.TZ = tz;
      const booking = { startAt: "2026-12-09T11:00:00.000Z" }; // 18:00 VN
      expect(targetStartAt(booking, "2026-12-10")).toBe("2026-12-10T11:00:00.000Z");
      expect(new Date(targetStartAt(booking, "2026-12-10")).toISOString()).toBe(
        new Date("2026-12-10T18:00:00+07:00").toISOString(),
      );
    },
  );

  it("giờ sớm (00:30 VN = 17:30Z hôm trước) không lệch ngày", () => {
    const booking = { startAt: "2026-12-09T17:30:00.000Z" }; // 00:30 VN 10/12
    expect(targetStartAt(booking, "2026-12-12")).toBe("2026-12-11T17:30:00.000Z");
  });
});

describe("TC-129 canDropOn", () => {
  it("sân cùng môn, ngày hợp lệ → true", () => {
    expect(can({})).toBe(true);
    expect(can({ date: "2026-11-28", court: court({ id: 6 }) })).toBe(true); // sân khác, cùng ngày
    expect(can({ date: "2026-11-29" })).toBe(true); // cùng sân khác ngày
  });

  it("sân khác môn hoặc đang ngừng → false", () => {
    expect(can({ court: court({ sportId: 3 }) })).toBe(false);
    expect(can({ court: court({ isActive: false }) })).toBe(false);
  });

  it("ngày đã qua → false", () => {
    expect(can({ date: "2026-11-22" })).toBe(false);
  });

  it("ngày vượt hôm nay + 84 → false; đúng +84 → true", () => {
    expect(can({ date: "2027-02-15" })).toBe(true); // 23/11 + 84 ngày
    expect(can({ date: "2027-02-16" })).toBe(false);
  });

  it("giờ mới ≤ bây giờ → false; hôm nay giờ còn tương lai → true", () => {
    const morning = { courtId: 5, sportId: 2, startAt: "2026-11-28T01:00:00.000Z" }; // 08:00 VN
    expect(can({ booking: morning, date: "2026-11-23" })).toBe(false); // 08:00 < 09:00
    expect(can({ booking: BOOKING, date: "2026-11-23" })).toBe(true); // 18:00 hôm nay
    // đúng bằng "bây giờ" cũng không được
    const sameInstant = { courtId: 5, sportId: 2, startAt: "2026-11-23T02:00:00.000Z" };
    expect(can({ booking: sameInstant, date: "2026-11-23" })).toBe(false);
  });

  it("đúng ô cũ (cùng sân, cùng ngày) → false", () => {
    expect(can({ court: court({ id: 5 }), date: "2026-11-28" })).toBe(false);
  });

  it("'hôm nay' theo ngày VN, không theo TZ máy", () => {
    process.env.TZ = "America/Los_Angeles";
    // 2026-11-22T20:00Z = 03:00 VN 23/11 → 22/11 vẫn là ngày đã qua
    const now = Date.parse("2026-11-22T20:00:00.000Z");
    expect(can({ date: "2026-11-22", now })).toBe(false);
    expect(can({ date: "2026-11-23", now })).toBe(true);
  });
});

describe("TC-130 giá, toast", () => {
  it("priceDiffers so chuỗi Decimal, không so số thực", () => {
    expect(priceDiffers("300000", "300000")).toBe(false);
    expect(priceDiffers("300000", "300000.00")).toBe(false);
    expect(priceDiffers("300000", "360000")).toBe(true);
    expect(priceDiffers("9007199254740993", "9007199254740992")).toBe(true);
  });

  it("moveToastText: mã đơn, sân, thứ, ngày, giờ VN", () => {
    expect(
      moveToastText({
        bookingId: 123,
        courtName: "Sân 2",
        startAt: "2026-12-10T11:00:00.000Z",
        endAt: "2026-12-10T12:30:00.000Z",
      }),
    ).toBe("Đã dời đơn #000123 sang Sân 2, Thứ Năm 10/12/2026 18:00 – 19:30");
    expect(undoToastText(123)).toBe("Đã hoàn tác dời đơn #000123");
  });

  it("moveSummaryText: giá khác → kèm giá cũ; giá bằng → không", () => {
    const base = {
      courtName: "Sân 2",
      startAt: "2026-12-10T12:00:00.000Z", // 19:00 VN
      endAt: "2026-12-10T13:30:00.000Z",
      oldPrice: "300000",
    };

    expect(moveSummaryText({ ...base, price: "330000" })).toBe(
      vnd("Mới: Sân 2 · Thứ Năm 10/12/2026 · 19:00 – 20:30 · 330.000 ₫ (cũ 300.000 ₫)"),
    );
    expect(moveSummaryText({ ...base, price: "300000" })).toBe(
      vnd("Mới: Sân 2 · Thứ Năm 10/12/2026 · 19:00 – 20:30 · 300.000 ₫"),
    );
  });

  it("priceChangeText và whenText", () => {
    expect(priceChangeText("300000", "360000")).toBe(vnd("Giá: 300.000 ₫ → 360.000 ₫"));
    expect(whenText("2026-11-28T11:00:00.000Z", "2026-11-28T12:30:00.000Z")).toBe(
      "Thứ Bảy 28/11/2026 18:00 – 19:30",
    );
  });
});

describe("nhãn giờ trong hộp Dời đơn", () => {
  it("Trống / Đã có đơn / Đã qua / Chưa có giá / Hiện tại", () => {
    expect(slotLabel({ status: "FREE", totalPrice: "1" })).toBe("Trống");
    expect(slotLabel({ status: "BUSY", totalPrice: "1" })).toBe("Đã có đơn");
    expect(slotLabel({ status: "PAST", totalPrice: "1" })).toBe("Đã qua");
    expect(slotLabel({ status: "FREE", totalPrice: null })).toBe("Chưa có giá");
    expect(slotLabel({ status: "CURRENT", totalPrice: "1" })).toBe("Hiện tại");
  });

  it("chỉ Trống có giá và Hiện tại chọn được", () => {
    expect(isSlotSelectable({ status: "FREE", totalPrice: "1" })).toBe(true);
    expect(isSlotSelectable({ status: "CURRENT", totalPrice: "1" })).toBe(true);
    expect(isSlotSelectable({ status: "FREE", totalPrice: null })).toBe(false);
    expect(isSlotSelectable({ status: "BUSY", totalPrice: "1" })).toBe(false);
    expect(isSlotSelectable({ status: "PAST", totalPrice: "1" })).toBe(false);
  });
});

describe("id kéo thả và khối đơn", () => {
  it("draggableId / cellId đi và về", () => {
    expect(parseDraggableId(draggableId(123))).toBe(123);
    expect(parseCellId(cellId(6, "2026-12-10"))).toEqual({ courtId: 6, date: "2026-12-10" });
    expect(parseDraggableId("cell:6:2026-12-10")).toBeNull();
    expect(parseCellId("booking:1")).toBeNull();
    expect(parseCellId("cell:x:2026-12-10")).toBeNull();
  });

  it("moveBlock chuyển khối sang sân khác, sắp theo giờ, không sửa bản cũ", () => {
    const cal = calendar({
      courts: [
        calCourt({ id: 5 }, [
          calBooking({ id: 201 }),
          calBooking({ id: 202, startAt: "2026-11-24T11:00:00.000Z" }),
        ]),
        calCourt({ id: 6, name: "Sân 2" }, [
          calBooking({ id: 301, startAt: "2026-11-25T12:00:00.000Z" }),
        ]),
      ],
    });
    const next = moveBlock(cal, 202, {
      courtId: 6,
      startAt: "2026-11-25T11:00:00.000Z",
      endAt: "2026-11-25T12:30:00.000Z",
    });
    expect(next.courts[0].bookings.map((b) => b.id)).toEqual([201]);
    expect(next.courts[1].bookings.map((b) => b.id)).toEqual([202, 301]);
    expect(findBlock(cal, 202)?.court.id).toBe(5); // bản cũ nguyên vẹn
    expect(findBlock(next, 202)?.booking.startAt).toBe("2026-11-25T11:00:00.000Z");
    expect(moveBlock(cal, 999, { courtId: 6, startAt: "", endAt: "" })).toBe(cal);
  });
});

describe("TC-163 định dạng chỉ qua lib/format.ts", () => {
  const FILES = [
    "move.ts",
    "move-announcements.ts",
    "errors.ts",
    "history.ts",
    "use-week-drag.ts",
    "use-moved-toast.ts",
    "components/move-booking-dialog.tsx",
    "components/week-table.tsx",
    "../../components/feedback/undo-toast.ts",
  ];

  it.each(FILES)("%s không tự định dạng ngày / giờ / tiền", (file) => {
    const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
    expect(source).not.toMatch(/toLocale\w*String|new Intl\.|\.toFixed\(|getHours\(|getMinutes\(/);
  });
});
