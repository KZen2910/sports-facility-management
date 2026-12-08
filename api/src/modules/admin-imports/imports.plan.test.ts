import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { type StateRule, type VenueState, buildPlan, foldKey, nameKey } from "./imports.plan";
import type { ParsedFile, RawCell, RawRow } from "./xlsxReader";

// excel-import TC-C01..C33 (unit): kiểm dòng, kế hoạch, cảnh báo, planKey. Hàm thuần, không DB.

const str = (text: string | null): RawCell | null =>
  text === null ? null : { kind: "string", text, formula: false };
const num = (text: string): RawCell => ({ kind: "number", text, formula: false });

const courtRow = (row: number, name: string | null, sport: string | null): RawRow => ({
  row,
  cells: [str(name), str(sport)],
});
const priceRow = (
  row: number,
  court: string,
  day: string,
  start: string,
  end: string,
  price: string | RawCell = "200000",
): RawRow => ({
  row,
  cells: [
    str(court),
    str(day),
    str(start),
    str(end),
    typeof price === "string" ? num(price) : price,
  ],
});
const file = (courts: RawRow[], prices: RawRow[]): ParsedFile => ({
  courtRows: courts,
  priceRows: prices,
});

const DAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const DOW: Record<string, number> = {
  "Thứ 2": 1,
  "Thứ 3": 2,
  "Thứ 4": 3,
  "Thứ 5": 4,
  "Thứ 6": 5,
  "Thứ 7": 6,
  "Chủ nhật": 0,
};

// Dòng giá của một sân cho 7 ngày (mỗi ngày các khung `slots`), số dòng bắt đầu từ `from`
const weekRows = (
  court: string,
  slots: [string, string, string][],
  from: number,
  days: string[] = DAYS,
): RawRow[] =>
  days.flatMap((day, i) =>
    slots.map(([a, b, p], k) => priceRow(from + i * slots.length + k, court, day, a, b, p)),
  );

const rule = (
  id: number,
  courtId: number,
  dow: number,
  a: string,
  b: string,
  p: string,
): StateRule => ({
  id,
  courtId,
  dayOfWeek: dow,
  startTime: a,
  endTime: b,
  pricePerHour: new Prisma.Decimal(p),
});

const THREE: [string, string, string][] = [
  ["06:00", "17:00", "200000"],
  ["17:00", "21:00", "300000"],
  ["21:00", "23:00", "250000"],
];
const TWO: [string, string, string][] = [
  ["06:00", "17:00", "150000"],
  ["17:00", "23:00", "250000"],
];

const dbRules = (courtId: number, slots: [string, string, string][], startId: number) =>
  [1, 2, 3, 4, 5, 6, 0].flatMap((dow, i) =>
    slots.map(([a, b, p], k) => rule(startId + i * slots.length + k, courtId, dow, a, b, p)),
  );

// Cụm V7 của test-cases: mở 06:00 – 23:00, Sân 1 (21 khung), Sân 2 (14 khung), môn Pickleball +
// Cầu lông đang hoạt động, Bóng đá mini đã ngừng
const v7 = (over: Partial<VenueState> = {}): VenueState => ({
  venue: {
    id: 7,
    name: "CLB Pickleball Sao Mai",
    slug: "clb-pickleball-sao-mai",
    openTime: "06:00",
    closeTime: "23:00",
    isActive: true,
  },
  courts: [
    { id: 1, name: "Sân 1", sportId: 1, isActive: true },
    { id: 2, name: "Sân 2", sportId: 1, isActive: true },
  ],
  sports: [
    { id: 1, name: "Pickleball", isActive: true },
    { id: 2, name: "Cầu lông", isActive: true },
    { id: 3, name: "Bóng đá mini", isActive: false },
  ],
  rules: [...dbRules(1, THREE, 100), ...dbRules(2, TWO, 200)],
  upcomingBookings: new Map(),
  ...over,
});

const messages = (plan: ReturnType<typeof buildPlan>) =>
  plan.errors.map((e) => `${e.sheet}|${e.row}|${e.column}|${e.message}`);

// F-OK: thêm Sân 3, 7 ngày × 2 khung cho Sân 1 và Sân 3, không có dòng của Sân 2
const fOk = () =>
  file(
    [courtRow(2, "Sân 3", "Pickleball")],
    [...weekRows("Sân 1", TWO, 2), ...weekRows("Sân 3", TWO, 2 + 14)],
  );

describe("excel-import TC-C01, C02: AC-02.1", () => {
  it("TC-C01: tóm tắt đúng số (QA-2: sân mới có khung tính vào 'thay bảng giá')", () => {
    const plan = buildPlan(fOk(), v7());
    expect(plan.errors).toEqual([]);
    expect(plan.summary).toMatchObject({
      courtsCreated: 1,
      courtsReplaced: 2,
      rulesWritten: 28,
      courtsUnchanged: 1,
      errorCount: 0,
    });
    expect(plan.hasChanges).toBe(true);
  });

  it("TC-C02: danh sách theo sân, sắp theo tên (numeric), pricePerHour là chuỗi Decimal", () => {
    const plan = buildPlan(fOk(), v7());
    expect(plan.courts.map((c) => [c.name, c.status])).toEqual([
      ["Sân 1", "REPLACE"],
      ["Sân 2", "UNCHANGED"],
      ["Sân 3", "NEW"],
    ]);
    const [s1, s2, s3] = plan.courts;
    expect(s1).toMatchObject({ ruleCountBefore: 21, ruleCountAfter: 14, courtId: 1 });
    expect(s3).toMatchObject({
      ruleCountBefore: 0,
      ruleCountAfter: 14,
      sportName: "Pickleball",
      courtId: null,
    });
    expect(s2).toMatchObject({ ruleCountBefore: 14, ruleCountAfter: 14, days: [] });
    expect(s1?.days).toHaveLength(7);
    expect(s1?.days[0]?.rules[0]).toEqual({
      startTime: "06:00",
      endTime: "17:00",
      pricePerHour: "150000",
    });
    const many = buildPlan(
      file([courtRow(2, "Sân 10", "Pickleball"), courtRow(3, "Sân 3", "Pickleball")], []),
      v7(),
    );
    expect(many.courts.map((c) => c.name)).toEqual(["Sân 1", "Sân 2", "Sân 3", "Sân 10"]);
  });
});

describe("excel-import TC-C03..C07: cảnh báo", () => {
  it("TC-C03: ngày còn khoảng chưa có giá trong giờ mở cửa", () => {
    const rows = [
      ...weekRows("Sân 3", [["06:00", "23:00", "200000"]], 2, DAYS.slice(0, 6)),
      priceRow(8, "Sân 3", "Chủ nhật", "06:00", "21:00"),
    ];
    const plan = buildPlan(file([courtRow(2, "Sân 3", "Pickleball")], rows), v7());
    expect(plan.errors).toEqual([]);
    const gap = plan.warnings.find((w) => w.code === "PRICE_GAP");
    expect(gap).toMatchObject({
      courtName: "Sân 3",
      dayOfWeek: 0,
      message: "Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00",
    });
    const sunday = plan.courts.find((c) => c.name === "Sân 3")?.days.find((d) => d.dayOfWeek === 0);
    expect(sunday?.gaps).toEqual([{ startTime: "21:00", endTime: "23:00" }]);
    expect(plan.warnings.filter((w) => w.code === "PRICE_GAP")).toHaveLength(1);
  });

  it("TC-C04: ngày đang có khung mà bản mới không còn → DAY_EMPTIED; ngày vốn trống vẫn trống thì không", () => {
    const state = v7({ rules: dbRules(1, THREE, 100).filter((r) => r.dayOfWeek !== 0) });
    // file chỉ có Thứ 2..Thứ 6 cho Sân 1: Thứ 7 từng có khung, Chủ nhật vốn trống
    const plan = buildPlan(file([], weekRows("Sân 1", THREE, 2, DAYS.slice(0, 5))), state);
    const emptied = plan.warnings.filter((w) => w.code === "DAY_EMPTIED");
    expect(emptied.map((w) => w.message)).toEqual(["Sân 1 – Thứ 7: sẽ không còn khung giá nào"]);
    expect(plan.warnings.some((w) => w.code === "PRICE_GAP" && w.dayOfWeek === 0)).toBe(true);
  });

  it("TC-C05: sân / cụm ngừng hoạt động → COURT_INACTIVE, VENUE_INACTIVE, không lỗi", () => {
    const state = v7({
      courts: [
        { id: 1, name: "Sân 1", sportId: 1, isActive: false },
        { id: 2, name: "Sân 2", sportId: 1, isActive: true },
      ],
      venue: { ...v7().venue, isActive: false },
    });
    const plan = buildPlan(file([], weekRows("Sân 1", TWO, 2)), state);
    expect(plan.errors).toEqual([]);
    expect(plan.warnings.map((w) => w.code)).toEqual(["VENUE_INACTIVE", "COURT_INACTIVE"]);
  });

  it("TC-C06: UPCOMING_BOOKINGS chỉ cho sân bị THAY", () => {
    const state = v7({
      upcomingBookings: new Map([
        [1, 5],
        [2, 3],
      ]),
    });
    const plan = buildPlan(fOk(), state);
    const upcoming = plan.warnings.filter((w) => w.code === "UPCOMING_BOOKINGS");
    expect(upcoming.map((w) => w.message)).toEqual([
      "Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt",
    ]);
    expect(plan.courts.find((c) => c.name === "Sân 2")?.upcomingBookingCount).toBe(3);
  });

  it("TC-C07: cả 5 loại cảnh báo cùng lúc vẫn không có lỗi", () => {
    const state = v7({
      courts: [
        { id: 1, name: "Sân 1", sportId: 1, isActive: false },
        { id: 2, name: "Sân 2", sportId: 1, isActive: true },
      ],
      venue: { ...v7().venue, isActive: false },
      upcomingBookings: new Map([[1, 2]]),
    });
    const rows = [
      ...weekRows("Sân 1", [["06:00", "22:00", "200000"]], 2, DAYS.slice(0, 5)), // gap 22-23, Thứ 7 trống
      ...weekRows("Sân 3", TWO, 40),
    ];
    const plan = buildPlan(file([courtRow(2, "Sân 3", "Pickleball")], rows), state);
    expect(plan.errors).toEqual([]);
    expect(new Set(plan.warnings.map((w) => w.code))).toEqual(
      new Set([
        "VENUE_INACTIVE",
        "COURT_INACTIVE",
        "UPCOMING_BOOKINGS",
        "DAY_EMPTIED",
        "PRICE_GAP",
      ]),
    );
    expect(plan.planKey).not.toBe("");
  });
});

describe("excel-import TC-C08..C13: chồng khung, giờ mở cửa, 48 khung", () => {
  const one = (rows: RawRow[]) => buildPlan(file([], rows), v7());

  it("TC-C08: chồng nhau báo CẢ HAI dòng", () => {
    const plan = one([
      priceRow(5, "Sân 1", "Thứ 2", "06:00", "17:00"),
      priceRow(9, "Sân 1", "Thứ 2", "16:00", "20:00"),
    ]);
    expect(messages(plan)).toEqual([
      "Bảng giá|5|Bắt đầu|Khung giờ bị chồng với dòng 9",
      "Bảng giá|9|Bắt đầu|Khung giờ bị chồng với dòng 5",
    ]);
  });

  it("TC-C09: 3 khung chồng đôi một → mỗi dòng nêu mọi dòng chồng; giống hệt là chồng; khác sân / khác thứ thì không", () => {
    const plan = one([
      priceRow(2, "Sân 1", "Thứ 2", "06:00", "12:00"),
      priceRow(3, "Sân 1", "Thứ 2", "10:00", "15:00"),
      priceRow(4, "Sân 1", "Thứ 2", "11:00", "13:00"),
      priceRow(5, "Sân 1", "Thứ 3", "06:00", "12:00"),
      priceRow(6, "Sân 2", "Thứ 2", "06:00", "12:00"),
    ]);
    expect(messages(plan)).toEqual([
      "Bảng giá|2|Bắt đầu|Khung giờ bị chồng với dòng 3, 4",
      "Bảng giá|3|Bắt đầu|Khung giờ bị chồng với dòng 2, 4",
      "Bảng giá|4|Bắt đầu|Khung giờ bị chồng với dòng 2, 3",
    ]);
    const twins = one([
      priceRow(2, "Sân 1", "Thứ 2", "06:00", "12:00"),
      priceRow(3, "Sân 1", "Thứ 2", "06:00", "12:00"),
    ]);
    expect(twins.errors).toHaveLength(2);
    const long = one([
      priceRow(2, "Sân 1", "Thứ 2", "06:00", "23:00"),
      priceRow(3, "Sân 1", "Thứ 2", "10:00", "11:00"),
    ]);
    expect(long.errors).toHaveLength(2);
  });

  it("TC-C10: khung kề nhau hợp lệ", () => {
    const plan = one([
      priceRow(2, "Sân 1", "Thứ 2", "06:00", "17:00", "200000"),
      priceRow(3, "Sân 1", "Thứ 2", "17:00", "23:00", "300000"),
    ]);
    expect(plan.errors).toEqual([]);
    const all = buildPlan(
      file(
        [],
        [
          priceRow(2, "Sân 1", "Thứ 2", "00:00", "22:00"),
          priceRow(3, "Sân 1", "Thứ 2", "22:00", "24:00"),
        ],
      ),
      v7({ venue: { ...v7().venue, openTime: "00:00", closeTime: "24:00" } }),
    );
    expect(all.errors).toEqual([]);
  });

  it("TC-C11: 48 khung / ngày hợp lệ; 49 → rulesMax trên mọi dòng của ngày đó", () => {
    const slots = (n: number) =>
      Array.from({ length: n }, (_, i) => {
        const start = i * 30;
        const hh = (m: number) =>
          `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        return priceRow(2 + i, "Sân 1", "Thứ 2", hh(start), hh(start + 30));
      });
    const state = v7({ venue: { ...v7().venue, openTime: "00:00", closeTime: "24:00" } });
    expect(buildPlan(file([], slots(48)), state).errors).toEqual([]);
    // 49 khung: khung thứ 49 chồng (cụm 24/7 chỉ có 48 mốc) nên dùng giờ trùng để đếm
    const rows = [...slots(48), priceRow(50, "Sân 1", "Thứ 2", "00:00", "00:30")];
    const plan = buildPlan(file([], rows), state);
    expect(plan.errors.filter((e) => e.message === "Mỗi ngày tối đa 48 khung giá")).toHaveLength(
      49,
    );
  });

  it("TC-C12: ngoài giờ mở cửa; cụm 24/7 nhận 00:00 – 24:00", () => {
    const bad = [
      ["05:00", "07:00"],
      ["22:00", "24:00"],
      ["06:00", "23:30"],
    ];
    const plan = one(
      bad.map(([a, b], i) => priceRow(2 + i, "Sân 1", DAYS[i] ?? "", a ?? "", b ?? "")),
    );
    expect(plan.errors.map((e) => e.message)).toEqual(
      Array(3).fill("Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00"),
    );
    for (const [a, b] of [
      ["06:00", "23:00"],
      ["06:30", "22:30"],
    ]) {
      expect(one([priceRow(2, "Sân 1", "Thứ 2", a ?? "", b ?? "")]).errors).toEqual([]);
    }
    const open24 = buildPlan(
      file([], [priceRow(2, "Sân 1", "Thứ 2", "00:00", "24:00")]),
      v7({ venue: { ...v7().venue, openTime: "00:00", closeTime: "24:00" } }),
    );
    expect(open24.errors).toEqual([]);
  });

  it("TC-C13: khung ngoài giờ trong DB xuất ra file rồi nhập lại → lỗi; sân không có dòng thì bỏ qua", () => {
    const outside = [rule(500, 1, 1, "05:00", "07:00", "200000"), ...dbRules(2, TWO, 200)];
    const state = v7({ rules: outside });
    const exported = file([], [priceRow(2, "Sân 1", "Thứ 2", "05:00", "07:00")]);
    const plan = buildPlan(exported, state);
    expect(messages(plan)).toEqual([
      "Bảng giá|2|Bắt đầu|Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00",
    ]);
    // Sân 1 không có dòng nào: giữ nguyên dù DB có khung ngoài giờ
    expect(buildPlan(file([courtRow(2, "Sân 3", "Pickleball")], []), state).errors).toEqual([]);
  });
});

describe("excel-import TC-C14..C22: sân con", () => {
  const courts = (rows: RawRow[], prices: RawRow[] = []) => buildPlan(file(rows, prices), v7());

  it("TC-C14: tên trùng trong file (NFC, trim, hoa thường) → báo cả hai dòng", () => {
    const plan = courts([courtRow(3, "Sân 3", "Pickleball"), courtRow(4, "sân 3 ", "Pickleball")]);
    expect(messages(plan)).toEqual([
      "Sân con|3|Tên sân con|Tên sân con bị trùng với dòng 4",
      "Sân con|4|Tên sân con|Tên sân con bị trùng với dòng 3",
    ]);
    const nfd = courts([
      courtRow(3, "Sân 3".normalize("NFD"), "Pickleball"),
      courtRow(4, "SÂN 3", "Pickleball"),
    ]);
    expect(nfd.errors).toHaveLength(2);
  });

  it("TC-C15: khác dấu trong file cũng là trùng (collation utf8mb4_unicode_ci)", () => {
    expect(
      courts([courtRow(2, "Sân 3", "Pickleball"), courtRow(3, "San 3", "Pickleball")]).errors,
    ).toHaveLength(2);
    expect(
      courts([courtRow(2, "Sân Đức", "Pickleball"), courtRow(3, "San Duc", "Pickleball")]).errors,
    ).toHaveLength(2);
    expect(foldKey("Sân Đức")).toBe("san duc");
    expect(nameKey("  SÂN 1 ")).toBe("sân 1");
  });

  it("TC-C16: gần trùng với sân trong DB; hoa thường / thừa khoảng trắng thì khớp", () => {
    const near = courts([courtRow(2, "San 1", "Pickleball")]);
    expect(messages(near)).toEqual([
      "Sân con|2|Tên sân con|Tên sân con gần trùng với 'Sân 1' đã có trong cụm, hãy ghi đúng tên",
    ]);
    for (const name of ["SÂN 1", "Sân 1 "]) {
      const plan = courts([courtRow(2, name, "Pickleball")]);
      expect(plan.errors).toEqual([]);
      expect(plan.hasChanges).toBe(false);
    }
  });

  it("TC-C17: Sân 1 khác môn → lỗi; cùng môn (không phân biệt hoa thường) → không đổi", () => {
    expect(messages(courts([courtRow(2, "Sân 1", "Cầu lông")]))).toEqual([
      "Sân con|2|Môn|Sân con đã có với môn Pickleball; đổi môn ở trang Cụm sân",
    ]);
    expect(courts([courtRow(2, "Sân 1", "pickleball")]).errors).toEqual([]);
  });

  it("TC-C18: môn không có, môn ngừng, môn chữ hoa; sân đã có + môn ngừng cùng môn không lỗi", () => {
    expect(messages(courts([courtRow(2, "Sân 3", "Tenis")]))).toEqual([
      "Sân con|2|Môn|Không tìm thấy môn 'Tenis'",
    ]);
    expect(messages(courts([courtRow(2, "Sân 3", "Bóng đá mini")]))).toEqual([
      "Sân con|2|Môn|Môn này đang ngừng hoạt động",
    ]);
    const upper = courts([courtRow(2, "Sân 3", "CẦU LÔNG")]);
    expect(upper.errors).toEqual([]);
    expect(upper.courts.find((c) => c.name === "Sân 3")?.sportId).toBe(2);
    const inactiveSport = buildPlan(
      file([courtRow(2, "Sân 1", "Pickleball")], []),
      v7({
        sports: [
          { id: 1, name: "Pickleball", isActive: false },
          { id: 2, name: "Cầu lông", isActive: true },
        ],
      }),
    );
    expect(inactiveSport.errors).toEqual([]);
  });

  it("TC-C19: bảng giá ghi sân không có", () => {
    const plan = courts(
      [courtRow(2, "Sân 3", "Pickleball")],
      [
        priceRow(2, "Sân 9", "Thứ 2", "06:00", "07:00"),
        priceRow(3, "Sân 3", "Thứ 2", "06:00", "07:00"),
      ],
    );
    expect(messages(plan)).toEqual([
      "Bảng giá|2|Sân con|Không tìm thấy sân con 'Sân 9' trong cụm hoặc trong sheet Sân con",
    ]);
  });

  it("TC-C20: sân mới có dòng lỗi ở sheet 'Sân con' → dòng giá của nó không báo lỗi dây chuyền", () => {
    const plan = courts(
      [courtRow(2, "Sân 3", "Tenis")],
      [priceRow(2, "Sân 3", "Thứ 2", "06:00", "07:00")],
    );
    expect(messages(plan)).toEqual(["Sân con|2|Môn|Không tìm thấy môn 'Tenis'"]);
  });

  it("TC-C21: dòng ví dụ còn nguyên → lỗi ở cả hai sheet, không tạo sân", () => {
    const plan = courts(
      [courtRow(2, "Sân ví dụ – xoá dòng này", "Pickleball")],
      [priceRow(2, "Sân ví dụ – xoá dòng này", "Thứ 2", "06:00", "07:00")],
    );
    expect(messages(plan)).toEqual([
      "Sân con|2|Tên sân con|Dòng ví dụ, vui lòng xoá trước khi nhập",
      "Bảng giá|2|Sân con|Dòng ví dụ, vui lòng xoá trước khi nhập",
    ]);
  });

  it("TC-C22: khoá theo cụm: sân của cụm khác không tính; tên trùng ở cụm khác vẫn là sân mới", () => {
    const plan = courts(
      [courtRow(2, "Sân Cụm Khác", "Pickleball")],
      [priceRow(2, "Sân 77", "Thứ 2", "06:00", "07:00")],
    );
    expect(messages(plan)).toEqual([
      "Bảng giá|2|Sân con|Không tìm thấy sân con 'Sân 77' trong cụm hoặc trong sheet Sân con",
    ]);
  });
});

describe("excel-import TC-C23, C24: báo mọi lỗi", () => {
  const fErr = () =>
    file(
      [],
      [
        priceRow(12, "Sân 1", "Thứ 2", "06:00", "07:00", "5000"),
        priceRow(13, "Sân 1", "Thứ 3", "17:15", "18:00"),
        priceRow(14, "Sân 1", "Thứ 8", "06:00", "07:00"),
        { row: 15, cells: [str("Sân 1"), str("Thứ 5"), str("06:00"), str("07:00"), null] },
        priceRow(15, "Sân 9", "Thứ 5", "06:00", "07:00"),
        priceRow(16, "Sân 1", "Thứ 6", "06:00", "07:00", "300500"),
      ],
    );

  it("TC-C23: đủ mọi lỗi, errorCount theo dòng, sắp theo sheet rồi dòng", () => {
    // dòng 15: hai lỗi (giá trống + sân không có) – dựng lại dòng 15 hợp nhất
    const rows = fErr().priceRows.filter((r) => r.cells[0]?.text !== "Sân 1" || r.row !== 15);
    const merged = rows.map((r) =>
      r.row === 15
        ? { row: 15, cells: [str("Sân 9"), str("Thứ 5"), str("06:00"), str("07:00"), null] }
        : r,
    );
    const plan = buildPlan(file([], merged), v7());
    expect(plan.errors).toHaveLength(6);
    expect(plan.summary.errorCount).toBe(5);
    expect(plan.errors.map((e) => e.row)).toEqual([12, 13, 14, 15, 15, 16]);
    expect(plan.errors.every((e) => e.sheet === "Bảng giá" && e.column !== null)).toBe(true);
    expect(plan.errors[0]).toEqual({
      sheet: "Bảng giá",
      row: 12,
      column: "Giá mỗi giờ",
      message: "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫",
    });
    expect(plan.courts).toEqual([]);
    expect(plan.planKey).toBe("");
  });

  it("TC-C24: giữ 500 lỗi đầu; errorsTruncated là số LỖI không trả (QA-8)", () => {
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) => priceRow(2 + i, "Sân 1", "Thứ 2", "17:15", "18:00"));
    const six = buildPlan(file([], rows(600)), v7());
    expect(six.errors).toHaveLength(500);
    expect(six.errorsTruncated).toBe(100);
    expect(six.summary.errorCount).toBe(600);
    expect(buildPlan(file([], rows(500)), v7()).errorsTruncated).toBe(0);
    const over = buildPlan(file([], rows(501)), v7());
    expect([over.errors.length, over.errorsTruncated]).toEqual([500, 1]);
  });
});

describe("excel-import TC-C25..C31: quyết định theo sân", () => {
  it("TC-C25: sân có dòng → thay CẢ 7 ngày; ngày không có dòng có rules rỗng", () => {
    const plan = buildPlan(file([], weekRows("Sân 1", TWO, 2, DAYS.slice(0, 5))), v7());
    const s1 = plan.courts.find((c) => c.name === "Sân 1");
    expect(s1?.status).toBe("REPLACE");
    expect(s1?.days).toHaveLength(7);
    expect(s1?.days.filter((d) => d.rules.length === 0).map((d) => d.dayOfWeek)).toEqual([6, 0]);
    expect(plan.warnings.filter((w) => w.code === "DAY_EMPTIED")).toHaveLength(2);
  });

  it("TC-C26: sân không có dòng nào → UNCHANGED, không DAY_EMPTIED", () => {
    const plan = buildPlan(
      file([courtRow(2, "Sân 2", "Pickleball")], weekRows("Sân 1", TWO, 2)),
      v7(),
    );
    const s2 = plan.courts.find((c) => c.name === "Sân 2");
    expect(s2).toMatchObject({ status: "UNCHANGED", days: [], rules: [] });
    expect(plan.warnings.some((w) => w.courtName === "Sân 2")).toBe(false);
  });

  it("TC-C27: nhập lại nguyên mẫu → không đổi; đổi thứ tự dòng cũng vậy; đổi 1 giá → REPLACE", () => {
    const exported = (reverse: boolean, tweak?: string): ParsedFile => {
      let row = 2;
      const rules = (courtId: number, name: string) =>
        v7()
          .rules.filter((r) => r.courtId === courtId)
          .map((r) =>
            priceRow(
              row++,
              name,
              DAYS[(r.dayOfWeek + 6) % 7] ?? "",
              r.startTime,
              r.endTime,
              row === 3 && tweak ? tweak : r.pricePerHour.toString(),
            ),
          );
      const prices = [...rules(1, "Sân 1"), ...rules(2, "Sân 2")];
      return file(
        [courtRow(2, "Sân 1", "Pickleball"), courtRow(3, "Sân 2", "Pickleball")],
        reverse ? prices.reverse() : prices,
      );
    };
    for (const reverse of [false, true]) {
      const plan = buildPlan(exported(reverse), v7());
      expect(plan.errors).toEqual([]);
      expect(plan.hasChanges).toBe(false);
      expect(plan.summary).toMatchObject({
        courtsCreated: 0,
        courtsReplaced: 0,
        courtsUnchanged: 2,
      });
    }
    // DB lưu "300000.00": Decimal bằng nhau coi là giống
    const withScale = v7({
      rules: v7().rules.map((r) => ({
        ...r,
        pricePerHour: new Prisma.Decimal(`${r.pricePerHour}.00`),
      })),
    });
    expect(buildPlan(exported(false), withScale).hasChanges).toBe(false);
    const changed = buildPlan(exported(false, "210000"), v7());
    expect(changed.hasChanges).toBe(true);
    expect(changed.courts.filter((c) => c.status === "REPLACE")).toHaveLength(1);
  });

  it("TC-C27: khung 24:00 so đúng", () => {
    const state = v7({
      venue: { ...v7().venue, openTime: "00:00", closeTime: "24:00" },
      rules: [rule(1, 1, 1, "00:00", "24:00", "200000")],
    });
    const same = buildPlan(file([], [priceRow(2, "Sân 1", "Thứ 2", "00:00", "24:00")]), state);
    expect(same.hasChanges).toBe(false);
  });

  it("TC-C28: sân mới không có dòng giá → NEW, 0 khung, một cảnh báo gộp, vẫn xác nhận được (QA-3)", () => {
    const plan = buildPlan(file([courtRow(2, "Sân 3", "Pickleball")], []), v7());
    expect(plan.courts.find((c) => c.name === "Sân 3")).toMatchObject({
      status: "NEW",
      ruleCountAfter: 0,
    });
    expect(plan.warnings).toEqual([
      {
        courtName: "Sân 3",
        dayOfWeek: null,
        code: "PRICE_GAP",
        message: "Sân 3 – chưa có bảng giá",
      },
    ]);
    expect(plan.summary).toMatchObject({ courtsCreated: 1, courtsReplaced: 0, rulesWritten: 0 });
    expect(plan.hasChanges).toBe(true);
  });

  it("TC-C29: chỉ có sheet Bảng giá / chỉ có sheet Sân con", () => {
    expect(
      buildPlan(file([], weekRows("Sân 1", TWO, 2)), v7()).courts.find((c) => c.name === "Sân 1")
        ?.status,
    ).toBe("REPLACE");
    expect(
      buildPlan(file([courtRow(2, "Sân 3", "Pickleball")], []), v7()).courts.find(
        (c) => c.name === "Sân 3",
      )?.status,
    ).toBe("NEW");
  });

  it("TC-C30: tên sân ở sheet giá khớp theo NFC / trim / hoa thường; khác dấu → gần trùng", () => {
    for (const name of ["sân 1 ", "SÂN 1", "Sân 1".normalize("NFD")]) {
      expect(
        buildPlan(file([], [priceRow(2, name, "Thứ 2", "06:00", "07:00")]), v7()).errors,
      ).toEqual([]);
    }
    const near = buildPlan(file([], [priceRow(2, "San 1", "Thứ 2", "06:00", "07:00")]), v7());
    expect(messages(near)).toEqual([
      "Bảng giá|2|Sân con|Tên sân con gần trùng với 'Sân 1' đã có trong cụm, hãy ghi đúng tên",
    ]);
  });

  it("TC-C31: ghi dayOfWeek 1..6 và 0 (Chủ nhật)", () => {
    const rows = DAYS.map((d, i) => priceRow(2 + i, "Sân 3", d, "06:00", "07:00"));
    const plan = buildPlan(file([courtRow(2, "Sân 3", "Pickleball")], rows), v7());
    const written = plan.courts.find((c) => c.name === "Sân 3")?.rules.map((r) => r.dayOfWeek);
    expect(written).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(DOW["Chủ nhật"]).toBe(0);
  });
});

describe("excel-import TC-C32: planKey", () => {
  const base = () => buildPlan(fOk(), v7());

  it("cùng đầu vào → cùng khoá; chỉ cảnh báo đổi → khoá giữ nguyên", () => {
    expect(base().planKey).toMatch(/^[0-9a-f]{64}$/);
    expect(buildPlan(fOk(), v7()).planKey).toBe(base().planKey);
    const warned = v7({
      upcomingBookings: new Map([[1, 9]]),
      courts: [
        { id: 1, name: "Sân 1", sportId: 1, isActive: false },
        { id: 2, name: "Sân 2", sportId: 1, isActive: false },
      ],
      venue: { ...v7().venue, isActive: false },
    });
    expect(buildPlan(fOk(), warned).planKey).toBe(base().planKey);
  });

  it("giờ mở cửa / thêm sân / đổi môn / đổi khung của sân BỊ THAY → khoá đổi", () => {
    const key = base().planKey;
    expect(
      buildPlan(fOk(), v7({ venue: { ...v7().venue, openTime: "07:00", closeTime: "22:00" } }))
        .planKey,
    ).not.toBe(key);
    // thêm sân "Sân 3" thì "Sân 3" của file thành sân đã có → kế hoạch khác
    const withSan3 = v7({
      courts: [...v7().courts, { id: 3, name: "Sân 3", sportId: 1, isActive: true }],
    });
    expect(buildPlan(fOk(), withSan3).planKey).not.toBe(key);
    const swapped = v7({
      courts: [
        { id: 1, name: "Sân 1", sportId: 2, isActive: true },
        { id: 2, name: "Sân 2", sportId: 1, isActive: true },
      ],
    });
    expect(buildPlan(fOk(), swapped).planKey).not.toBe(key);
    const edited = v7({
      rules: v7().rules.map((r) =>
        r.id === 100 ? { ...r, pricePerHour: new Prisma.Decimal(1) } : r,
      ),
    });
    expect(buildPlan(fOk(), edited).planKey).not.toBe(key);
  });

  it("đổi khung của sân KHÔNG bị thay → khoá giữ nguyên", () => {
    const edited = v7({
      rules: v7().rules.map((r) =>
        r.courtId === 2 && r.id === 200 ? { ...r, pricePerHour: new Prisma.Decimal(1) } : r,
      ),
    });
    expect(buildPlan(fOk(), edited).planKey).toBe(base().planKey);
  });
});

describe("excel-import TC-C33: hiệu năng buildPlan", () => {
  it("F-MAX (50 sân, 2.000 khung) < 200 ms", () => {
    const names = Array.from({ length: 50 }, (_, i) => `Sân mới ${i + 1}`);
    const prices: RawRow[] = [];
    for (let i = 0; i < 2000; i++) {
      const court = names[i % 50] ?? "";
      const k = Math.floor(i / 50); // 0..39 → 7 ngày × tối đa 6 khung
      const day = DAYS[k % 7] ?? "";
      const slot = Math.floor(k / 7);
      const start = 6 + slot * 2;
      prices.push(
        priceRow(
          2 + i,
          court,
          day,
          `${String(start).padStart(2, "0")}:00`,
          `${String(start + 2).padStart(2, "0")}:00`,
        ),
      );
    }
    const parsed = file(
      names.map((n, i) => courtRow(2 + i, n, "Pickleball")),
      prices,
    );
    const began = performance.now();
    const plan = buildPlan(parsed, v7());
    const ms = performance.now() - began;
    expect(plan.errors).toEqual([]);
    expect(plan.summary).toMatchObject({ courtsCreated: 50, rulesWritten: 2000 });
    expect(ms).toBeLessThan(200);
  });
});

describe("excel-import TC-C34, C35: giới hạn thông báo chồng khung (TB-1)", () => {
  const one = (rows: RawRow[]) => buildPlan(file([], rows), v7());

  it("TC-C34: nhóm ≤ 48 khung chồng nhau → mỗi thông báo liệt kê tối đa 5 dòng + 'và X dòng khác'", () => {
    // 12 khung cùng giờ: mỗi dòng chồng với 11 dòng còn lại
    const rows = Array.from({ length: 12 }, (_, i) =>
      priceRow(2 + i, "Sân 1", "Thứ 2", "06:00", "12:00"),
    );
    const plan = one(rows);
    expect(plan.errors).toHaveLength(12);
    expect(plan.errors[0]?.message).toBe(
      "Khung giờ bị chồng với dòng 3, 4, 5, 6, 7 và 6 dòng khác",
    );
    expect(Math.max(...plan.errors.map((e) => e.message.length))).toBeLessThan(80);
  });

  it("TC-C35: nhóm > 48 khung chỉ báo lỗi số lượng, không kiểm cặp; 2.000 khung cùng giờ < 300 ms", () => {
    const rows = Array.from({ length: 2000 }, (_, i) =>
      priceRow(2 + i, "Sân 1", "Thứ 2", "06:00", "12:00"),
    );
    const began = performance.now();
    const plan = one(rows);
    const ms = performance.now() - began;
    expect(ms).toBeLessThan(300);
    expect(plan.errors.every((e) => e.message === "Mỗi ngày tối đa 48 khung giá")).toBe(true);
    expect(plan.summary.errorCount).toBe(2000);
    expect(JSON.stringify(plan).length).toBeLessThan(100_000);
  });
});
