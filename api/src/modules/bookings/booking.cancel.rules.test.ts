import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import type { AppError } from "../../lib/errors";
import {
  CANCELLABLE_STATUSES,
  CANCEL_NOTICE_HOURS,
  adminCancelPolicy,
  cancelPolicy,
  classifyCancelFailure,
} from "./booking.cancel.rules";

// my-account TC-090, TC-091, TC-092 (hằng số), TC-028 (thứ tự). Hàm thuần, không cần DB.
// "Bây giờ" = 18:00:00.000 Thứ Sáu 13/11/2026 giờ VN.

const NOW = new Date("2026-11-13T11:00:00.000Z");
const H = 60 * 60_000;
const at = (ms: number) => new Date(NOW.getTime() + ms);
const { PENDING, CONFIRMED, CHECKED_IN, CANCELLED } = BookingStatus;

const errOf = (e: AppError) => ({ status: e.status, code: e.code, message: e.message });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("my-account TC-092: hằng số", () => {
  it("24 giờ; chỉ PENDING, CONFIRMED huỷ được", () => {
    expect(CANCEL_NOTICE_HOURS).toBe(24);
    expect(CANCELLABLE_STATUSES).toEqual([PENDING, CONFIRMED]);
  });
});

describe("my-account TC-090: cancelPolicy (Q-QA-01 so tới mili giây)", () => {
  it.each([
    ["CONFIRMED, còn đúng 24 giờ", CONFIRMED, 24 * H, true],
    ["CONFIRMED, còn 24 giờ + 1 ms", CONFIRMED, 24 * H + 1, true],
    ["CONFIRMED, còn 48 giờ", CONFIRMED, 48 * H, true],
    ["PENDING, còn 48 giờ", PENDING, 48 * H, true],
    ["CONFIRMED, thiếu 1 ms", CONFIRMED, 24 * H - 1, false],
    ["CONFIRMED, thiếu 1 giây", CONFIRMED, 24 * H - 1000, false],
    ["CHECKED_IN, còn 48 giờ", CHECKED_IN, 48 * H, false],
    ["CONFIRMED, đang diễn ra", CONFIRMED, -30 * 60_000, false],
    ["CONFIRMED, đã qua", CONFIRMED, -48 * H, false],
  ])("%s → cancellable %s", (_name, status, offset, expected) => {
    const startAt = at(offset);
    const policy = cancelPolicy({ status, startAt }, NOW);
    expect(policy.cancellable).toBe(expected);
    expect(policy.cancelDeadline?.toISOString()).toBe(
      new Date(startAt.getTime() - 24 * H).toISOString(),
    );
  });

  it("CANCELLED → cancellable false, cancelDeadline null", () => {
    expect(cancelPolicy({ status: CANCELLED, startAt: at(48 * H) }, NOW)).toEqual({
      cancellable: false,
      cancelDeadline: null,
    });
  });

  it("đơn 14/11 18:00 VN: hạn 13/11 11:00Z; now −1 ms / đúng hạn được; +1 ms / +1 s hết hạn", () => {
    const startAt = new Date("2026-11-14T11:00:00.000Z");
    expect(cancelPolicy({ status: CONFIRMED, startAt }, NOW)).toEqual({
      cancellable: true,
      cancelDeadline: new Date("2026-11-13T11:00:00.000Z"),
    });
    expect(cancelPolicy({ status: CONFIRMED, startAt }, at(-1)).cancellable).toBe(true);
    expect(cancelPolicy({ status: CONFIRMED, startAt }, at(1)).cancellable).toBe(false);
    expect(cancelPolicy({ status: CONFIRMED, startAt }, at(1000)).cancellable).toBe(false);
  });

  it("không phụ thuộc TZ của máy chạy (chỉ so mốc tuyệt đối)", () => {
    const startAt = new Date("2026-11-14T11:00:00.000Z");
    const before = process.env["TZ"];
    try {
      const results = ["UTC", "America/New_York", "Asia/Ho_Chi_Minh"].map((tz) => {
        process.env["TZ"] = tz;
        const p = cancelPolicy({ status: CONFIRMED, startAt }, NOW);
        return JSON.stringify([p.cancellable, p.cancelDeadline?.toISOString()]);
      });
      expect(new Set(results).size).toBe(1);
    } finally {
      if (before === undefined) delete process.env["TZ"];
      else process.env["TZ"] = before;
    }
  });
});

describe("my-account TC-091, TC-028: classifyCancelFailure theo thứ tự BR-07", () => {
  const classify = (row: { status: BookingStatus; startAt: Date } | null) =>
    errOf(classifyCancelFailure(row, NOW).error);

  const NOT_FOUND = { status: 404, code: "NOT_FOUND", message: "Không tìm thấy đơn" };
  const ALREADY = {
    status: 409,
    code: "BOOKING_ALREADY_CANCELLED",
    message: "Đơn này đã được huỷ trước đó",
  };
  const NOT_CANCELLABLE = {
    status: 422,
    code: "BOOKING_NOT_CANCELLABLE",
    message: "Đơn này không thể huỷ",
  };
  const DEADLINE = {
    status: 422,
    code: "CANCEL_DEADLINE_PASSED",
    message: "Chỉ huỷ được trước giờ chơi 24 giờ",
  };

  it("không có dòng (không tồn tại / của người khác) → 404", () => {
    expect(classify(null)).toEqual(NOT_FOUND);
  });

  it("CANCELLED (tương lai, đã qua, còn 1 giờ) → 409, ưu tiên hơn đã qua / quá hạn", () => {
    expect(classify({ status: CANCELLED, startAt: at(48 * H) })).toEqual(ALREADY);
    expect(classify({ status: CANCELLED, startAt: at(-48 * H) })).toEqual(ALREADY);
    expect(classify({ status: CANCELLED, startAt: at(H) })).toEqual(ALREADY);
  });

  it("CHECKED_IN (tương lai, còn 1 giờ) → BOOKING_NOT_CANCELLABLE, ưu tiên hơn quá hạn", () => {
    expect(classify({ status: CHECKED_IN, startAt: at(48 * H) })).toEqual(NOT_CANCELLABLE);
    expect(classify({ status: CHECKED_IN, startAt: at(H) })).toEqual(NOT_CANCELLABLE);
  });

  it("đã bắt đầu (startAt = now, now − 1 giờ) → BOOKING_NOT_CANCELLABLE", () => {
    expect(classify({ status: CONFIRMED, startAt: NOW })).toEqual(NOT_CANCELLABLE);
    expect(classify({ status: CONFIRMED, startAt: at(-H) })).toEqual(NOT_CANCELLABLE);
    expect(classify({ status: PENDING, startAt: at(-H) })).toEqual(NOT_CANCELLABLE);
  });

  it("còn 1 ms / 23 giờ / thiếu 1 ms tới 24 giờ → CANCEL_DEADLINE_PASSED", () => {
    expect(classify({ status: CONFIRMED, startAt: at(1) })).toEqual(DEADLINE);
    expect(classify({ status: CONFIRMED, startAt: at(23 * H) })).toEqual(DEADLINE);
    expect(classify({ status: PENDING, startAt: at(24 * H - 1) })).toEqual(DEADLINE);
  });

  it("trạng thái 'không thể' (CONFIRMED +48 giờ) → 409 + cờ unclassified; hàm thuần không log", () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const failure = classifyCancelFailure({ status: CONFIRMED, startAt: at(48 * H) }, NOW);
    expect(errOf(failure.error)).toEqual(ALREADY);
    expect(failure.unclassified).toBe(true);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("các nhánh đã biết → unclassified = false", () => {
    for (const row of [
      null,
      { status: CANCELLED, startAt: at(48 * H) },
      { status: CHECKED_IN, startAt: at(48 * H) },
      { status: CONFIRMED, startAt: at(H) },
    ]) {
      expect(classifyCancelFailure(row, NOW).unclassified).toBe(false);
    }
  });
});

describe("admin-bookings TC-080: adminCancelPolicy (BR-05, so tới mili giây, không áp 24 giờ)", () => {
  it.each([
    ["PENDING, startAt − 1 ms", PENDING, 1, true],
    ["CONFIRMED, startAt − 1 ms", CONFIRMED, 1, true],
    ["CONFIRMED, còn 9 giờ (< 24 giờ)", CONFIRMED, 9 * H, true],
    ["PENDING, now = startAt", PENDING, 0, false],
    ["CONFIRMED, now = startAt", CONFIRMED, 0, false],
    ["CONFIRMED, startAt + 1 ms", CONFIRMED, -1, false],
    ["CHECKED_IN tương lai", CHECKED_IN, 48 * H, false],
    ["CANCELLED tương lai", CANCELLED, 48 * H, false],
  ])("%s → %s", (_name, status, offset, expected) => {
    expect(adminCancelPolicy({ status, startAt: at(offset) }, NOW)).toBe(expected);
  });
});

describe("admin-bookings TC-080, TC-033: classifyCancelFailure(row, now, 0) – nhánh Quản lý", () => {
  const classify0 = (row: { status: BookingStatus; startAt: Date } | null) =>
    errOf(classifyCancelFailure(row, NOW, 0).error);

  it("null → 404; CANCELLED → 409 (kể cả đã qua); CHECKED_IN / startAt ≤ now → 422 NOT_CANCELLABLE", () => {
    expect(classify0(null)).toEqual({
      status: 404,
      code: "NOT_FOUND",
      message: "Không tìm thấy đơn",
    });
    expect(classify0({ status: CANCELLED, startAt: at(48 * H) }).code).toBe(
      "BOOKING_ALREADY_CANCELLED",
    );
    expect(classify0({ status: CANCELLED, startAt: at(-48 * H) }).code).toBe(
      "BOOKING_ALREADY_CANCELLED",
    );
    expect(classify0({ status: CHECKED_IN, startAt: at(48 * H) }).code).toBe(
      "BOOKING_NOT_CANCELLABLE",
    );
    expect(classify0({ status: CHECKED_IN, startAt: at(-48 * H) }).code).toBe(
      "BOOKING_NOT_CANCELLABLE",
    );
    expect(classify0({ status: CONFIRMED, startAt: NOW }).code).toBe("BOOKING_NOT_CANCELLABLE");
    expect(classify0({ status: CONFIRMED, startAt: at(-H) }).code).toBe("BOOKING_NOT_CANCELLABLE");
  });

  it("CONFIRMED còn 1 ms / 1 giờ với noticeMs 0 → nhánh không phân loại được, không bao giờ CANCEL_DEADLINE_PASSED", () => {
    for (const offset of [1, H, 23 * H]) {
      const failure = classifyCancelFailure({ status: CONFIRMED, startAt: at(offset) }, NOW, 0);
      expect(failure.unclassified).toBe(true);
      expect(failure.error.code).not.toBe("CANCEL_DEADLINE_PASSED");
    }
  });

  it("không truyền noticeMs → mặc định 24 giờ của khách như cũ", () => {
    expect(classifyCancelFailure({ status: CONFIRMED, startAt: at(H) }, NOW).error.code).toBe(
      "CANCEL_DEADLINE_PASSED",
    );
  });
});
