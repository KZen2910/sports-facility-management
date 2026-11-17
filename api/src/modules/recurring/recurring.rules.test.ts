import { afterEach, describe, expect, it } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import {
  type Clash,
  type StoredSeries,
  buildOccurrences,
  commonRecurringId,
  conflictDatesOf,
  findConflicts,
  fromDbDate,
  isSameSeriesResubmit,
  seriesShape,
  seriesStatus,
  sessionIndex,
  toDbDate,
} from "./recurring.rules";

// recurring TC-090..TC-092 (design recurring-booking 2.2). Hàm thuần, không cần DB. Mọi ca sinh buổi
// chạy với TZ=UTC và TZ=America/New_York (đổi TZ lúc chạy) và kết quả phải giống hệt nhau.

const ORIGINAL_TZ = process.env["TZ"];
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env["TZ"];
  else process.env["TZ"] = ORIGINAL_TZ;
});

const vn = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00.000+07:00`);
const iso = (d: Date) => d.toISOString();
const TZS = ["UTC", "America/New_York", "Asia/Ho_Chi_Minh"];

// Chạy `fn` với từng TZ, kiểm kết quả giống hệt nhau rồi trả kết quả đầu
const sameInEveryTz = <T>(fn: () => T): T => {
  const results = TZS.map((tz) => {
    process.env["TZ"] = tz;
    return JSON.stringify(fn());
  });
  for (const r of results) expect(r).toBe(results[0]);
  process.env["TZ"] = TZS[0];
  return fn();
};

const S8_DATES = [
  "2026-11-17",
  "2026-11-24",
  "2026-12-01",
  "2026-12-08",
  "2026-12-15",
  "2026-12-22",
  "2026-12-29",
  "2027-01-05",
];

describe("TC-090 buildOccurrences", () => {
  it("S8: 8 buổi Thứ Ba 18:00–19:30 qua năm mới, index 1..8, cùng thời lượng 90'", () => {
    const occ = sameInEveryTz(() =>
      buildOccurrences(vn("2026-11-17", "18:00"), vn("2026-11-17", "19:30"), 8),
    );
    expect(occ.map((o) => o.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(occ.map((o) => o.date)).toEqual(S8_DATES);
    for (const o of occ) {
      expect(iso(o.startAt)).toBe(`${o.date}T11:00:00.000Z`);
      expect(iso(o.endAt)).toBe(`${o.date}T12:30:00.000Z`);
    }
  });

  it("buổi kết thúc 24:00: endAt = 17:00Z cùng ngày UTC với startAt", () => {
    const occ = sameInEveryTz(() =>
      buildOccurrences(vn("2026-11-17", "23:00"), vn("2026-11-18", "00:00"), 3),
    );
    expect(occ.map((o) => [o.date, iso(o.startAt), iso(o.endAt)])).toEqual([
      ["2026-11-17", "2026-11-17T16:00:00.000Z", "2026-11-17T17:00:00.000Z"],
      ["2026-11-24", "2026-11-24T16:00:00.000Z", "2026-11-24T17:00:00.000Z"],
      ["2026-12-01", "2026-12-01T16:00:00.000Z", "2026-12-01T17:00:00.000Z"],
    ]);
  });

  it("00:00 Thứ Tư VN: date là ngày VN, startAt là 17:00Z của ngày UTC hôm trước", () => {
    const occ = sameInEveryTz(() =>
      buildOccurrences(vn("2026-11-18", "00:00"), vn("2026-11-18", "01:00"), 3),
    );
    expect(occ.map((o) => [o.date, iso(o.startAt)])).toEqual([
      ["2026-11-18", "2026-11-17T17:00:00.000Z"],
      ["2026-11-25", "2026-11-24T17:00:00.000Z"],
      ["2026-12-02", "2026-12-01T17:00:00.000Z"],
    ]);
  });

  it("12 tuần qua 14/03/2027 (Mỹ đổi giờ) với TZ=America/New_York: mọi buổi 18:00 VN (TL-8)", () => {
    process.env["TZ"] = "America/New_York";
    const occ = buildOccurrences(vn("2027-03-09", "18:00"), vn("2027-03-09", "19:30"), 12);
    expect(occ).toHaveLength(12);
    expect(occ[0]?.date).toBe("2027-03-09");
    expect(occ[11]?.date).toBe("2027-05-25");
    for (const o of occ) {
      expect(iso(o.startAt)).toBe(`${o.date}T11:00:00.000Z`);
      expect(iso(o.endAt)).toBe(`${o.date}T12:30:00.000Z`);
      expect(new Date(`${o.date}T00:00:00Z`).getUTCDay()).toBe(2);
    }
    // Giống hệt khi chạy TZ=UTC
    process.env["TZ"] = "UTC";
    const utc = buildOccurrences(vn("2027-03-09", "18:00"), vn("2027-03-09", "19:30"), 12);
    expect(JSON.stringify(utc)).toBe(JSON.stringify(occ));
  });

  it("tối thiểu 2, tối đa 12 buổi", () => {
    const s = vn("2026-11-17", "18:00");
    const e = vn("2026-11-17", "19:00");
    expect(buildOccurrences(s, e, 2)).toHaveLength(2);
    const twelve = buildOccurrences(s, e, 12);
    expect(twelve).toHaveLength(12);
    expect(twelve[11]?.date).toBe("2027-02-02");
  });
});

describe("TC-091 seriesShape, toDbDate / fromDbDate, sessionIndex", () => {
  it("seriesShape: S8, 23:00–24:00, 00:00 Thứ Tư VN", () => {
    sameInEveryTz(() => seriesShape(vn("2026-11-17", "18:00"), vn("2026-11-17", "19:30")));
    expect(seriesShape(vn("2026-11-17", "18:00"), vn("2026-11-17", "19:30"))).toEqual({
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      startDate: "2026-11-17",
    });
    expect(seriesShape(vn("2026-11-17", "23:00"), vn("2026-11-18", "00:00"))).toEqual({
      dayOfWeek: 2,
      startTime: "23:00",
      endTime: "24:00",
      startDate: "2026-11-17",
    });
    expect(seriesShape(vn("2026-11-18", "00:00"), vn("2026-11-18", "01:00"))).toEqual({
      dayOfWeek: 3,
      startTime: "00:00",
      endTime: "01:00",
      startDate: "2026-11-18",
    });
  });

  it("toDbDate lưu nửa đêm UTC của ngày VN; khứ hồi giữ nguyên (không dùng vietnamDayStartUtc)", () => {
    expect(toDbDate("2026-11-17").toISOString()).toBe("2026-11-17T00:00:00.000Z");
    for (const d of ["2026-11-17", "2027-01-05", "2028-02-29", "2026-12-31"]) {
      expect(fromDbDate(toDbDate(d))).toBe(d);
    }
  });

  it("sessionIndex: buổi 01/12 → 3, 05/01/2027 → 8, Cụm Z buổi 3 → 3 (ngày VN, không lệch UTC)", () => {
    const idx = sameInEveryTz(() => [
      sessionIndex("2026-11-17", vn("2026-12-01", "18:00")),
      sessionIndex("2026-11-17", vn("2027-01-05", "18:00")),
      sessionIndex("2026-11-18", vn("2026-12-02", "00:00")),
      sessionIndex("2026-11-17", vn("2026-11-17", "23:00")),
    ]);
    expect(idx).toEqual([3, 8, 3, 1]);
  });
});

// --- TC-092 -----------------------------------------------------------------------------------

const S8 = buildOccurrences(vn("2026-11-17", "18:00"), vn("2026-11-17", "19:30"), 8);
let nextId = 1;
const clash = (
  start: Date,
  minutes: number,
  extra: Partial<Pick<Clash, "userId" | "recurringId">> = {},
): Clash => ({
  id: nextId++,
  userId: extra.userId ?? 2,
  startAt: start,
  endAt: new Date(start.getTime() + minutes * 60_000),
  recurringId: extra.recurringId ?? null,
});

describe("TC-092 findConflicts", () => {
  it("chạm mép trước / sau, Thứ Tư, sau buổi cuối → không trùng", () => {
    const rows = [
      clash(vn("2026-12-01", "19:30"), 60), // liền sau buổi 3
      clash(vn("2026-12-01", "17:00"), 60), // liền trước buổi 3
      clash(vn("2026-11-17", "14:00"), 240), // kết thúc đúng lúc buổi 1 bắt đầu
      clash(vn("2026-12-02", "18:00"), 90), // Thứ Tư
      clash(vn("2027-01-12", "18:00"), 90), // sau buổi cuối
    ];
    expect(findConflicts(S8, rows).size).toBe(0);
  });

  it("bao trùm / chồng một phần → trùng; 2 dòng cùng buổi → 1 buổi với 2 dòng", () => {
    const a = clash(vn("2026-12-01", "18:00"), 30);
    const b = clash(vn("2026-12-01", "19:00"), 30);
    const c = clash(vn("2026-11-17", "14:30"), 240); // chồng buổi 1
    const d = clash(vn("2027-01-05", "19:00"), 60); // buổi cuối
    const e = clash(vn("2026-12-22", "17:00"), 240); // bao trùm buổi 6
    const result = findConflicts(S8, [a, b, c, d, e]);
    expect([...result.keys()]).toEqual([1, 3, 6, 8]);
    expect(result.get(3)?.map((x) => x.id)).toEqual([a.id, b.id]);
    expect(conflictDatesOf(S8, result)).toEqual([
      "2026-11-17",
      "2026-12-01",
      "2026-12-22",
      "2027-01-05",
    ]);
  });
});

describe("TC-092 isSameSeriesResubmit / commonRecurringId", () => {
  const userId = 7;
  const series: StoredSeries = {
    id: 12,
    userId,
    courtId: 5,
    weeks: 8,
    dayOfWeek: 2,
    startTime: "18:00",
    endTime: "19:30",
    startDate: "2026-11-17",
  };
  const wanted = {
    courtId: 5,
    weeks: 8,
    dayOfWeek: 2,
    startTime: "18:00",
    endTime: "19:30",
    startDate: "2026-11-17",
  };
  const own = S8.map((o) => clash(o.startAt, 90, { userId, recurringId: 12 }));

  it("cùng chuỗi của chính khách → true (kể cả khi đã huỷ lẻ vài buổi, TL-6)", () => {
    expect(commonRecurringId(own)).toBe(12);
    expect(isSameSeriesResubmit(own, userId, series, wanted)).toBe(true);
    expect(isSameSeriesResubmit(own.slice(1), userId, series, wanted)).toBe(true);
  });

  it("khác weeks / ngày bắt đầu / giờ / sân → false", () => {
    expect(isSameSeriesResubmit(own, userId, series, { ...wanted, weeks: 10 })).toBe(false);
    expect(isSameSeriesResubmit(own, userId, series, { ...wanted, startDate: "2026-11-24" })).toBe(
      false,
    );
    expect(isSameSeriesResubmit(own, userId, series, { ...wanted, endTime: "19:00" })).toBe(false);
    expect(isSameSeriesResubmit(own, userId, series, { ...wanted, courtId: 6 })).toBe(false);
  });

  it("có thêm 1 đơn lẻ của chính khách / chuỗi của người khác / recurringId null → false", () => {
    const single = clash(vn("2026-12-08", "19:30"), 60, { userId });
    expect(commonRecurringId([...own, single])).toBeNull();
    expect(isSameSeriesResubmit([...own, single], userId, series, wanted)).toBe(false);
    const others = S8.map((o) => clash(o.startAt, 90, { userId: 99, recurringId: 12 }));
    expect(isSameSeriesResubmit(others, userId, { ...series, userId: 99 }, wanted)).toBe(false);
    expect(isSameSeriesResubmit(others, userId, series, wanted)).toBe(false);
    expect(isSameSeriesResubmit([single], userId, series, wanted)).toBe(false);
    expect(isSameSeriesResubmit(own, userId, null, wanted)).toBe(false);
    expect(isSameSeriesResubmit([], userId, series, wanted)).toBe(false);
  });
});

describe("TC-092 seriesStatus (BR-08)", () => {
  const now = vn("2026-11-23", "20:00");
  const s = (status: BookingStatus, endAt: Date) => ({ status, endAt });
  const { CONFIRMED, CANCELLED, CHECKED_IN, PENDING } = BookingStatus;

  it("còn buổi tương lai → ACTIVE; mọi buổi huỷ → CANCELLED; mọi buổi qua → ENDED", () => {
    expect(
      seriesStatus(
        [s(CONFIRMED, vn("2026-11-17", "19:30")), s(CONFIRMED, vn("2026-11-24", "19:30"))],
        now,
      ),
    ).toBe("ACTIVE");
    expect(
      seriesStatus(
        [s(CANCELLED, vn("2026-11-24", "19:30")), s(CANCELLED, vn("2026-12-01", "19:30"))],
        now,
      ),
    ).toBe("CANCELLED");
    expect(
      seriesStatus(
        [s(CONFIRMED, vn("2026-11-10", "19:30")), s(CANCELLED, vn("2026-12-01", "19:30"))],
        now,
      ),
    ).toBe("ENDED");
  });

  it("buổi kết thúc đúng now → ENDED; chỉ còn buổi đang diễn ra (endAt = now + 1 ms) → ACTIVE", () => {
    expect(seriesStatus([s(CHECKED_IN, now)], now)).toBe("ENDED");
    expect(seriesStatus([s(PENDING, new Date(now.getTime() + 1))], now)).toBe("ACTIVE");
  });
});
