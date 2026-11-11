import { afterEach, describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { toSlot } from "../pricing/pricing.calc";
import {
  type RuleRow,
  buildCourtCells,
  groupPriceTable,
  isCourtFreeFor,
  minPriceWithinHours,
} from "./browse.calc";

// Hàm thuần của tra cứu công khai (design 2.2): TC-050..TC-053.
// Phút trong ngày: 06:00 = 360, 23:00 = 1380, 24:00 = 1440.

const OPEN = 360;
const CLOSE = 1380;

const rule = (dayOfWeek: number, startTime: string, endTime: string, price: number): RuleRow => ({
  dayOfWeek,
  startTime,
  endTime,
  pricePerHour: new Prisma.Decimal(price),
});

const everyDay = (startTime: string, endTime: string, price: number) =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => rule(d, startTime, endTime, price));

// Ngày 12/11/2026 (Thứ 5): 00:00 giờ VN = 2026-11-11T17:00:00Z.
const DAY_START = new Date("2026-11-11T17:00:00.000Z");
const vn = (hhmm: string, dayOffset = 0) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(DAY_START.getTime() + (dayOffset * 1440 + (h ?? 0) * 60 + (m ?? 0)) * 60_000);
};

describe("TC-050 minPriceWithinHours", () => {
  it.each<[string, RuleRow[], string | null]>([
    ["không có khung", [], null],
    ["chỉ khung chạm mép mở 05:00–06:00", [rule(1, "05:00", "06:00", 50_000)], null],
    ["chỉ khung chạm mép đóng 23:00–24:00", [rule(1, "23:00", "24:00", 50_000)], null],
    [
      "khung 22:00–24:00 có phần trong giờ",
      [rule(1, "22:00", "24:00", 60_000), rule(1, "06:00", "22:00", 150_000)],
      "60000",
    ],
    [
      "min của mọi ngày trong tuần",
      [rule(1, "06:00", "23:00", 200_000), rule(0, "06:00", "23:00", 120_000)],
      "120000",
    ],
    [
      "khung cũ chồng nhau",
      [rule(1, "06:00", "17:00", 200_000), rule(1, "16:00", "20:00", 100_000)],
      "100000",
    ],
    ["giá lẻ", [rule(1, "06:00", "23:00", 10_001)], "10001"],
  ])("%s", (_name, rules, expected) => {
    const result = minPriceWithinHours(rules, OPEN, CLOSE);
    if (expected === null) expect(result).toBeNull();
    else {
      expect(result).toBeInstanceOf(Prisma.Decimal);
      expect(result?.toString()).toBe(expected);
    }
  });
});

describe("TC-051 groupPriceTable", () => {
  it("(a) T2–T6 giống nhau, T7 = CN → 2 nhóm [1..5], [6,0]", () => {
    const rules = [
      ...[1, 2, 3, 4, 5].flatMap((d) => [
        rule(d, "06:00", "17:00", 120_000),
        rule(d, "17:00", "23:00", 200_000),
      ]),
      rule(6, "06:00", "23:00", 250_000),
      rule(0, "06:00", "23:00", 250_000),
    ];
    expect(groupPriceTable(rules, OPEN, CLOSE)).toEqual([
      {
        days: [1, 2, 3, 4, 5],
        slots: [
          { startTime: "06:00", endTime: "17:00", pricePerHour: "120000" },
          { startTime: "17:00", endTime: "23:00", pricePerHour: "200000" },
        ],
      },
      { days: [6, 0], slots: [{ startTime: "06:00", endTime: "23:00", pricePerHour: "250000" }] },
    ]);
  });

  it("(b) T2 và T4 giống nhau, T3 khác → nhóm [1,3] trước nhóm [2]", () => {
    const rules = [
      rule(1, "06:00", "23:00", 100_000),
      rule(2, "06:00", "23:00", 150_000),
      rule(3, "06:00", "23:00", 100_000),
    ];
    const groups = groupPriceTable(rules, OPEN, CLOSE).map((g) => g.days);
    expect(groups).toEqual([[1, 3], [2], [4, 5, 6, 0]]);
  });

  it("(c) chỉ CN có khung → nhóm rỗng [1..6] trước, [0] sau", () => {
    const groups = groupPriceTable([rule(0, "06:00", "23:00", 100_000)], OPEN, CLOSE);
    expect(groups).toEqual([
      { days: [1, 2, 3, 4, 5, 6], slots: [] },
      { days: [0], slots: [{ startTime: "06:00", endTime: "23:00", pricePerHour: "100000" }] },
    ]);
  });

  it("(d) khung truyền lộn thứ tự → slots sắp theo giờ", () => {
    const rules = [rule(1, "17:00", "23:00", 200_000), rule(1, "06:00", "17:00", 120_000)];
    const monday = groupPriceTable(rules, OPEN, CLOSE)[0];
    expect(monday?.slots.map((s) => s.startTime)).toEqual(["06:00", "17:00"]);
  });

  it("(e) cùng giờ khác giá giữa T2 và T3 → 2 nhóm khác nhau", () => {
    const rules = [rule(1, "06:00", "23:00", 100_000), rule(2, "06:00", "23:00", 100_001)];
    expect(
      groupPriceTable(rules, OPEN, CLOSE)
        .slice(0, 2)
        .map((g) => g.days),
    ).toEqual([[1], [2]]);
  });

  it("(f)(g) khung vượt giờ mở cửa bị cắt, khung nằm ngoài bị bỏ", () => {
    const rules = [
      rule(1, "05:00", "06:00", 50_000),
      rule(1, "05:00", "07:00", 80_000),
      rule(1, "22:00", "24:00", 90_000),
    ];
    expect(groupPriceTable(rules, OPEN, CLOSE)[0]).toEqual({
      days: [1],
      slots: [
        { startTime: "06:00", endTime: "07:00", pricePerHour: "80000" },
        { startTime: "22:00", endTime: "23:00", pricePerHour: "90000" },
      ],
    });
  });

  it('(h) cụm đóng 24:00 giữ chuỗi "24:00"', () => {
    const groups = groupPriceTable(everyDay("00:00", "24:00", 100_000), 0, 1440);
    expect(groups).toEqual([
      {
        days: [1, 2, 3, 4, 5, 6, 0],
        slots: [{ startTime: "00:00", endTime: "24:00", pricePerHour: "100000" }],
      },
    ]);
  });
});

describe("TC-052 isCourtFreeFor", () => {
  const full = [rule(4, "06:00", "23:00", 100_000)].map(toSlot);
  const now = vn("14:10", -1); // 14:10 hôm nay (11/11); ô kiểm tra là ngày mai trừ khi ghi khác
  const check = (
    start: string,
    opts: {
      rules?: typeof full;
      bookings?: { startAt: Date; endAt: Date }[];
      now?: Date;
      dayOffset?: number;
    } = {},
  ) => {
    const slotStartUtc = vn(start, opts.dayOffset ?? 0);
    const [h, m] = start.split(":").map(Number);
    return isCourtFreeFor({
      rules: opts.rules ?? full,
      open: OPEN,
      close: CLOSE,
      slotStartUtc,
      slotEndUtc: new Date(slotStartUtc.getTime() + 60 * 60_000),
      startMinute: (h ?? 0) * 60 + (m ?? 0),
      now: opts.now ?? now,
      bookings: opts.bookings ?? [],
    });
  };

  it("khung trong giờ, giá kín, chưa qua, không đơn → true", () => {
    expect(check("18:00")).toBe(true);
  });

  it("kết thúc bằng giờ đóng cửa → true; vượt giờ đóng / trước giờ mở → false", () => {
    expect(check("22:00")).toBe(true);
    expect(check("22:30")).toBe(false);
    expect(check("05:30")).toBe(false);
  });

  it("hở giá 18:30–19:00 hoặc không có khung → false", () => {
    const gap = [rule(4, "06:00", "18:30", 1), rule(4, "19:00", "23:00", 1)].map(toSlot);
    expect(check("18:00", { rules: gap })).toBe(false);
    expect(check("18:00", { rules: [] })).toBe(false);
  });

  it("bắt đầu = now → false; now + 1 ms → true", () => {
    const start = vn("18:00");
    expect(check("18:00", { now: start })).toBe(false);
    expect(check("18:00", { now: new Date(start.getTime() - 1) })).toBe(true);
  });

  it("đơn chạm mép không chặn, đơn chồng chặn", () => {
    const b = (s: string, e: string) => ({ startAt: vn(s), endAt: vn(e) });
    expect(check("18:00", { bookings: [b("17:00", "18:00"), b("19:00", "20:00")] })).toBe(true);
    expect(check("18:00", { bookings: [b("18:30", "18:45")] })).toBe(false);
  });
});

describe("TC-053 buildCourtCells", () => {
  const originalTz = process.env["TZ"];
  afterEach(() => {
    if (originalTz === undefined) delete process.env["TZ"];
    else process.env["TZ"] = originalTz;
  });

  const fullDay = [{ start: 0, end: 1440 }];
  const build = (opts: {
    open?: number;
    close?: number;
    rules?: { start: number; end: number }[];
    bookings?: { startAt: Date; endAt: Date }[];
    now?: Date;
  }) =>
    buildCourtCells({
      dayStartUtc: DAY_START,
      open: opts.open ?? OPEN,
      close: opts.close ?? CLOSE,
      rules: opts.rules ?? fullDay,
      bookings: opts.bookings ?? [],
      now: opts.now ?? vn("00:00", -1),
    });
  const statusAt = (cells: ReturnType<typeof build>, start: string) =>
    cells.find((c) => c.start === start)?.status;

  it("ưu tiên PAST → BOOKED → UNAVAILABLE → AVAILABLE", () => {
    // Hở giá 08:00–10:00; đơn 08:00–09:00 và 12:00–12:30; bây giờ 08:10
    const cells = build({
      rules: [
        { start: 0, end: 480 },
        { start: 600, end: 1440 },
      ],
      bookings: [
        { startAt: vn("08:00"), endAt: vn("09:00") },
        { startAt: vn("09:00"), endAt: vn("09:30") },
      ],
      now: vn("08:10"),
    });
    expect(statusAt(cells, "08:00")).toBe("PAST"); // đã qua + có đơn + hở giá
    expect(statusAt(cells, "09:00")).toBe("BOOKED"); // có đơn + hở giá
    expect(statusAt(cells, "09:30")).toBe("UNAVAILABLE"); // hở giá
    expect(statusAt(cells, "10:00")).toBe("AVAILABLE");
  });

  it("06:00–23:00 → 34 ô, 06:00 … 22:30; close 24:00 → ô cuối 23:30; open = close − 30 → 1 ô", () => {
    const cells = build({});
    expect(cells).toHaveLength(34);
    expect(cells[0]?.start).toBe("06:00");
    expect(cells.at(-1)?.start).toBe("22:30");
    const midnight = build({ open: 0, close: 1440 });
    expect(midnight).toHaveLength(48);
    expect(midnight.at(-1)?.start).toBe("23:30");
    expect(build({ open: 1350, close: 1380 })).toEqual([{ start: "22:30", status: "AVAILABLE" }]);
  });

  it("đơn 18:00–19:30 phủ 3 ô; ô 19:30 chạm mép không bị", () => {
    const cells = build({ bookings: [{ startAt: vn("18:00"), endAt: vn("19:30") }] });
    expect(["17:30", "18:00", "18:30", "19:00", "19:30"].map((s) => statusAt(cells, s))).toEqual([
      "AVAILABLE",
      "BOOKED",
      "BOOKED",
      "BOOKED",
      "AVAILABLE",
    ]);
  });

  it("hở giá 11:00–13:00 → 4 ô UNAVAILABLE; khung ngoài giờ không sinh ô", () => {
    const cells = build({
      rules: [
        { start: 300, end: 360 }, // 05:00–06:00 ngoài giờ
        { start: 360, end: 660 },
        { start: 780, end: 1380 },
      ],
    });
    expect(cells.filter((c) => c.status === "UNAVAILABLE").map((c) => c.start)).toEqual([
      "11:00",
      "11:30",
      "12:00",
      "12:30",
    ]);
    expect(cells[0]?.start).toBe("06:00");
  });

  it("now 14:10 → ô 14:00 PAST, 14:30 không; now đúng 14:30 → ô 14:30 PAST", () => {
    const cells = build({ now: vn("14:10") });
    expect(statusAt(cells, "14:00")).toBe("PAST");
    expect(statusAt(cells, "14:30")).toBe("AVAILABLE");
    expect(statusAt(build({ now: vn("14:30") }), "14:30")).toBe("PAST");
  });

  it.each(["UTC", "Asia/Ho_Chi_Minh", "America/New_York"])(
    "kết quả không đổi theo TZ của máy (%s)",
    (tz) => {
      process.env["TZ"] = tz;
      const cells = build({
        now: vn("14:10"),
        bookings: [{ startAt: vn("18:00"), endAt: vn("19:30") }],
      });
      expect(cells.filter((c) => c.status === "BOOKED").map((c) => c.start)).toEqual([
        "18:00",
        "18:30",
        "19:00",
      ]);
      expect(cells.filter((c) => c.status === "PAST")).toHaveLength(17); // 06:00 … 14:00
    },
  );
});
