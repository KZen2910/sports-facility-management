import { afterAll, describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { BOOKING_STATUS_LABEL } from "../../lib/bookingStatus";
import { type DemoViewer, NOT_DEMO } from "../../lib/demoViewer";
import type { OccupancyCore } from "../admin-dashboard/dashboard.service";
import {
  BOOKING_LIST_COLUMNS,
  type Cell,
  type ExportBookingRow,
  SHEET_NAMES,
  bookingRowCells,
  cancelledByText,
  contentDisposition,
  dailySheet,
  dateCell,
  dateTimeCell,
  exportFileName,
  infoSheet,
  moneyCell,
  occupancySheet,
  recurringText,
  sportSheet,
  textCell,
  venueSheet,
} from "./exports.view";

// excel-export TC-B01..B24 (unit): hàm thuần, chạy lặp với TZ khác nhau (TC-B11).

const text = (c: Cell): string | null => (c?.kind === "text" ? c.value : null);
const texts = (cells: readonly Cell[]) =>
  cells.map((c) => (c === null ? null : (c as { value: unknown }).value));

describe("excel-export TC-B01..B03: tên file và Content-Disposition", () => {
  it("BR-11", () => {
    expect(exportFileName("2026-11-01", "2026-11-30", "clb-pickleball-sao-mai")).toBe(
      "bao-cao-dat-san_clb-pickleball-sao-mai_2026-11-01_2026-11-30.xlsx",
    );
    expect(exportFileName("2026-11-01", "2026-11-30")).toBe(
      "bao-cao-dat-san_2026-11-01_2026-11-30.xlsx",
    );
    expect(exportFileName("2026-11-01", "2026-11-30", "san-2")).toContain("_san-2_");
  });

  it.each([
    "../etc/passwd",
    'a"b',
    "a;b",
    "a\r\nSet-Cookie: x=1",
    "%0d%0a",
    "Sân Thể Thao",
    "a".repeat(500),
    "",
    "---",
    "///",
  ])("slug bẩn %j chỉ còn [a-z0-9_-] và đuôi .xlsx", (slug) => {
    const name = exportFileName("2026-11-01", "2026-11-30", slug);
    expect(name).toMatch(/^[a-z0-9_-]+\.xlsx$/);
    expect(name.length).toBeLessThanOrEqual(255);
    expect(name).not.toContain("__");
    if (/^[-/]*$/.test(slug) || slug === "") {
      expect(name).toBe("bao-cao-dat-san_2026-11-01_2026-11-30.xlsx");
    }
  });

  it("Content-Disposition: attachment, filename và filename* cùng giá trị", () => {
    const name = "bao-cao-dat-san_2026-11-01_2026-11-30.xlsx";
    expect(contentDisposition(name)).toBe(
      `attachment; filename="${name}"; filename*=UTF-8''${name}`,
    );
    expect(contentDisposition('a"b\r\n.xlsx')).not.toMatch(/["\r\n;].*["\r\n;].*["\r\n]\.xlsx/);
    expect(contentDisposition("x.xlsx").startsWith("attachment")).toBe(true);
  });
});

describe("excel-export TC-B04: nhãn trạng thái", () => {
  it("đủ 4 khoá, đúng chữ như web", () => {
    expect(BOOKING_STATUS_LABEL).toEqual({
      PENDING: "Chờ xác nhận",
      CONFIRMED: "Đã xác nhận",
      CHECKED_IN: "Đã nhận sân",
      CANCELLED: "Đã huỷ",
    });
  });
});

describe("excel-export TC-B05/B06: tiền là ô số nguyên", () => {
  it("giá trị và định dạng", () => {
    expect(moneyCell(new Prisma.Decimal("450000"))).toEqual({
      kind: "number",
      value: 450000,
      format: '#,##0 "₫"',
    });
    expect(moneyCell(new Prisma.Decimal("0"))).toMatchObject({ kind: "number", value: 0 });
    expect((moneyCell(new Prisma.Decimal("999999999999")) as { value: number }).value).toBe(
      999999999999,
    );
  });

  it("vượt số nguyên an toàn của Excel → ném lỗi, không ghi sai", () => {
    expect(() => moneyCell(new Prisma.Decimal("9007199254740993"))).toThrow(RangeError);
  });

  it("tổng 20.000 đơn 999.999.999 cộng bằng Decimal khớp BigInt", () => {
    const rows = Array.from({ length: 20_000 }, () => ({
      amount: new Prisma.Decimal("999999999"),
      count: 1,
    }));
    const sheet = dailySheet("2026-12-01", "2026-12-01", new Map([["2026-12-01", rows[0]!]]));
    const total = rows.reduce((a, r) => a.plus(r.amount), new Prisma.Decimal(0)).toFixed(0);
    expect(total).toBe((BigInt(999999999) * 20000n).toString());
    expect(moneyCell(new Prisma.Decimal(total))).toMatchObject({
      kind: "number",
      value: Number(total),
    });
    expect(sheet.rows).toHaveLength(2);
  });
});

const ZONES: ReadonlyArray<readonly [string, number]> = [
  ["UTC", 0],
  ["America/New_York", 240], // tháng 7: UTC-4 → getTimezoneOffset = 240
  ["Asia/Tokyo", -540],
  ["Asia/Ho_Chi_Minh", -420],
];
const originalTz = process.env["TZ"];
afterAll(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

const row = (over: Partial<ExportBookingRow> = {}): ExportBookingRow => ({
  id: 7,
  userId: 11,
  startAt: new Date("2026-12-05T11:00:00.000Z"),
  endAt: new Date("2026-12-05T12:30:00.000Z"),
  totalPrice: new Prisma.Decimal(450000),
  status: BookingStatus.CONFIRMED,
  createdAt: new Date("2026-11-20T03:15:00.000Z"),
  court: {
    id: 1,
    name: "Sân 1",
    isActive: true,
    sport: { id: 1, name: "Pickleball" },
    venue: { id: 1, slug: "san-a", name: "Cụm A", isActive: true },
  },
  user: { name: "Nguyễn Văn Ẩn", phone: "0901234567", email: "an@test.local" },
  recurring: null,
  checkedInAt: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelledById: null,
  cancelReason: null,
  ...over,
});

describe.each(ZONES)("excel-export TC-B07..B11 với TZ=%s", (zone, offset) => {
  const useZone = () => {
    process.env["TZ"] = zone;
    // "TZ thực sự có hiệu lực": tháng 7 là mùa hè của New York (UTC-4)
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(offset);
  };
  const cells = (r: ExportBookingRow) => bookingRowCells(r);

  it("TC-B07: ngày là ô ngày nửa đêm UTC, thứ, giờ HH:mm, thời lượng", () => {
    useZone();
    const c = cells(row());
    expect(c[0]).toEqual({ kind: "number", value: 7, format: "0" });
    expect(c[1]).toEqual({
      kind: "date",
      value: new Date("2026-12-05T00:00:00.000Z"),
      format: "dd/mm/yyyy",
    });
    expect(text(c[2]!)).toBe("Thứ Bảy");
    expect(text(c[3]!)).toBe("18:00");
    expect(text(c[4]!)).toBe("19:30");
    expect((c[5] as { value: number }).value).toBe(90);
    // serial Excel nguyên (không phần lẻ)
    expect(((c[1] as { value: Date }).value.getTime() / 86_400_000) % 1).toBe(0);
  });

  it("TC-B08: ngày theo giờ VN ở sát nửa đêm", () => {
    useZone();
    const at = (iso: string) =>
      cells(row({ startAt: new Date(iso), endAt: new Date(Date.parse(iso) + 3_600_000) }));
    const day = (c: Cell[]) => [
      (c[1] as { value: Date }).value.toISOString().slice(0, 10),
      text(c[2]!),
    ];
    expect(day(at("2026-12-05T17:30:00.000Z"))).toEqual(["2026-12-06", "Chủ nhật"]);
    expect(day(at("2026-12-05T16:59:59.000Z"))).toEqual(["2026-12-05", "Thứ Bảy"]);
    expect(day(at("2026-12-05T17:00:00.000Z"))).toEqual(["2026-12-06", "Chủ nhật"]);
  });

  it("TC-B09: kết thúc nửa đêm là 24:00", () => {
    useZone();
    const t = (s: string, e: string) => {
      const c = cells(row({ startAt: new Date(s), endAt: new Date(e) }));
      return [text(c[3]!), text(c[4]!)];
    };
    expect(t("2026-12-05T15:00:00.000Z", "2026-12-05T17:00:00.000Z")).toEqual(["22:00", "24:00"]);
    expect(t("2026-12-05T16:00:00.000Z", "2026-12-05T17:00:00.000Z")).toEqual(["23:00", "24:00"]);
    expect(t("2026-12-04T17:00:00.000Z", "2026-12-04T18:00:00.000Z")).toEqual(["00:00", "01:00"]);
  });

  it("TC-B10: ngày giờ dịch +7 giờ", () => {
    useZone();
    const f = (iso: string) => (dateTimeCell(new Date(iso)) as { value: Date }).value.toISOString();
    expect(f("2026-11-20T03:15:00.000Z")).toBe("2026-11-20T10:15:00.000Z");
    expect(f("2026-11-20T18:00:00.000Z")).toBe("2026-11-21T01:00:00.000Z");
    expect(f("2026-12-31T17:30:00.000Z")).toBe("2027-01-01T00:30:00.000Z");
    expect(dateTimeCell(null)).toBeNull();
    expect(dateTimeCell(new Date("2026-11-20T03:15:00.000Z"))).toMatchObject({
      format: "dd/mm/yyyy hh:mm",
    });
  });

  it("TC-B11: ngày chuyển giờ mùa hè của Mỹ không ảnh hưởng", () => {
    useZone();
    for (const iso of ["2026-03-08T07:30:00.000Z", "2026-11-01T06:30:00.000Z"]) {
      const start = new Date(iso);
      const c = cells(row({ startAt: start, endAt: new Date(start.getTime() + 3_600_000) }));
      expect(text(c[3]!)).toBe(`${String((start.getUTCHours() + 7) % 24).padStart(2, "0")}:30`);
    }
  });

  it("TC-B17: đủ ngày của kỳ có chuyển giờ Mỹ, không mất / lặp ngày", () => {
    useZone();
    const sheet = dailySheet("2026-03-01", "2026-03-31", new Map());
    expect(sheet.rows).toHaveLength(32);
    const days = sheet.rows
      .slice(0, 31)
      .map((r) => (r.cells[0] as { value: Date }).value.toISOString().slice(0, 10));
    expect(new Set(days).size).toBe(31);
    expect(days[0]).toBe("2026-03-01");
    expect(days[30]).toBe("2026-03-31");
  });
});

describe("excel-export TC-B12..B15: cột của danh sách đơn", () => {
  it("định kỳ", () => {
    expect(recurringText({ id: 12, weeks: 8, index: 3 })).toBe("Chuỗi #12 · Buổi 3/8");
    expect(recurringText(null)).toBeNull();
    const c = bookingRowCells(
      row({ recurring: { id: 12, weeks: 8, startDate: new Date("2026-11-21T00:00:00.000Z") } }),
    );
    expect(text(c[14]!)).toBe("Chuỗi #12 · Buổi 3/8");
  });

  it("người huỷ", () => {
    expect(cancelledByText(CancelActor.CUSTOMER, undefined, false)).toBe("Khách");
    expect(cancelledByText(CancelActor.ADMIN, "Nguyễn Văn Quản", false)).toBe(
      "Quản lý Nguyễn Văn Quản",
    );
    expect(cancelledByText(CancelActor.ADMIN, undefined, false)).toBe("Quản lý");
    expect(cancelledByText(null, undefined, false)).toBeNull();
    // người xuất là demo: chỉ "Quản lý", không kèm tên (chủ dự án chốt)
    expect(cancelledByText(CancelActor.ADMIN, "Nguyễn Văn Quản", true)).toBe("Quản lý");
  });

  it("T-1: người xuất là demo chỉ thấy lý do huỷ của khách hoặc của tài khoản seed", () => {
    const viewer: DemoViewer = { isDemo: true, seedUserIds: new Set([1]) };
    const reason = (over: Partial<ExportBookingRow>, v: DemoViewer = viewer) =>
      text(
        bookingRowCells(row({ status: BookingStatus.CANCELLED, cancelReason: "Lý do", ...over }), {
          viewer: v,
        })[19]!,
      );
    // Quản lý thật huỷ (id 99 không phải seed) → trống; Quản lý đã xoá (id null) → trống
    expect(reason({ cancelledBy: CancelActor.ADMIN, cancelledById: 99 })).toBeNull();
    expect(reason({ cancelledBy: CancelActor.ADMIN, cancelledById: null })).toBeNull();
    // tài khoản seed huỷ, hoặc khách huỷ → giữ lý do
    expect(reason({ cancelledBy: CancelActor.ADMIN, cancelledById: 1 })).toBe("Lý do");
    expect(reason({ cancelledBy: CancelActor.CUSTOMER, cancelledById: 99 })).toBe("Lý do");
    // người xuất không phải demo: luôn thấy
    expect(reason({ cancelledBy: CancelActor.ADMIN, cancelledById: 99 }, NOT_DEMO)).toBe("Lý do");
  });

  it("ô trống là null, không '—' hay chuỗi rỗng", () => {
    const c = bookingRowCells(row({ user: { name: "A", phone: null, email: "a@t.local" } }));
    expect(c[10]).toBeNull(); // SĐT
    for (const i of [14, 16, 17, 18, 19]) expect(c[i], `cột ${i}`).toBeNull();
  });

  it("SĐT là ô chữ, giữ số 0 đầu", () => {
    for (const phone of ["0901234567", "09******12", "+84901234567"]) {
      const c = bookingRowCells(row({ user: { name: "A", phone, email: "a@t.local" } }));
      expect(c[10]).toEqual({ kind: "text", value: phone });
    }
  });

  it("20 cột đúng thứ tự BR-04", () => {
    expect(BOOKING_LIST_COLUMNS.map((c) => c.header)).toEqual([
      "Mã đơn",
      "Ngày",
      "Thứ",
      "Bắt đầu",
      "Kết thúc",
      "Thời lượng (phút)",
      "Cụm sân",
      "Sân con",
      "Môn",
      "Khách",
      "Số điện thoại",
      "Email",
      "Trạng thái",
      "Thành tiền",
      "Định kỳ",
      "Đặt lúc",
      "Nhận sân lúc",
      "Huỷ lúc",
      "Người huỷ",
      "Lý do huỷ",
    ]);
    expect(bookingRowCells(row())).toHaveLength(20);
  });

  it("che SĐT / email khi người xem demo và khách không phải tài khoản seed (lưới an toàn)", () => {
    const viewer: DemoViewer = { isDemo: true, seedUserIds: new Set([1]) };
    const c = bookingRowCells(row(), { viewer });
    expect(text(c[10]!)).toMatch(/\*/);
    expect(text(c[11]!)).toMatch(/\*/);
    expect(text(bookingRowCells(row({ userId: 1 }), { viewer })[11]!)).toBe("an@test.local");
  });

  it("họ tên, lý do, tên cụm đi qua textCell (chuỗi độc vẫn là ô chữ)", () => {
    const c = bookingRowCells(
      row({
        user: { name: '=HYPERLINK("x")', phone: "+1+1", email: "@SUM(A1)" },
        cancelReason: "=1+1",
        status: BookingStatus.CANCELLED,
      }),
    );
    for (const i of [9, 10, 11, 19]) expect(c[i]?.kind, `cột ${i}`).toBe("text");
    expect(text(c[9]!)).toBe('=HYPERLINK("x")');
  });
});

describe("excel-export TC-B16..B21: sheet tổng hợp", () => {
  const d = (n: number) => new Prisma.Decimal(n);

  it("tên 6 sheet đúng thứ tự, ≤ 31 ký tự, không ký tự cấm", () => {
    expect([...SHEET_NAMES]).toEqual([
      "Thông tin",
      "Doanh thu theo ngày",
      "Doanh thu theo cụm",
      "Doanh thu theo môn",
      "Lấp đầy theo khung giờ",
      "Danh sách đơn",
    ]);
    for (const n of SHEET_NAMES) {
      expect(n.length).toBeLessThanOrEqual(31);
      expect(n).not.toMatch(/[[\]:*?/\\]/);
    }
  });

  it("tiêu đề cột các sheet", () => {
    const query = { from: "2026-12-01", to: "2026-12-01" } as const;
    const info = infoSheet({ query, venueName: null, count: 0, now: new Date(), isDemo: false });
    expect(info.columns.map((c) => c.header)).toEqual(["Mục", "Giá trị"]);
    expect(dailySheet("2026-12-01", "2026-12-01", new Map()).columns.map((c) => c.header)).toEqual([
      "Ngày",
      "Thứ",
      "Số đơn",
      "Doanh thu",
    ]);
    expect(venueSheet([]).columns.map((c) => c.header)).toEqual([
      "Cụm sân",
      "Trạng thái cụm",
      "Số đơn",
      "Doanh thu",
    ]);
    expect(sportSheet([]).columns.map((c) => c.header)).toEqual(["Môn", "Số đơn", "Doanh thu"]);
  });

  it("sheet 2: đủ 31 ngày, ngày 0 đơn ghi 0, dòng Tổng bằng tổng các dòng", () => {
    const by = new Map([
      ["2026-12-03", { amount: d(100_000), count: 1 }],
      ["2026-12-10", { amount: d(250_000), count: 2 }],
      ["2026-12-31", { amount: d(50_000), count: 1 }],
    ]);
    const sheet = dailySheet("2026-12-01", "2026-12-31", by);
    expect(sheet.rows).toHaveLength(32);
    expect(sheet.rows[0]!.cells[2]).toEqual({ kind: "number", value: 0, format: "0" });
    expect((sheet.rows[0]!.cells[3] as { value: number }).value).toBe(0);
    expect(text(sheet.rows[2]!.cells[1]!)).toBe("Thứ Năm"); // 03/12/2026
    const total = sheet.rows[31]!;
    expect(total.bold).toBe(true);
    expect(texts(total.cells).slice(0, 1)).toEqual(["Tổng"]);
    expect((total.cells[2] as { value: number }).value).toBe(4);
    expect((total.cells[3] as { value: number }).value).toBe(400_000);
  });

  it("sheet 3: sắp doanh thu giảm dần rồi theo tên (vi), nhãn trạng thái cụm, dòng Tổng", () => {
    const sheet = venueSheet([
      { name: "Sao Mai", isActive: true, amount: d(50_000), count: 1 },
      { name: "Ánh Dương", isActive: true, amount: d(50_000), count: 1 },
      { name: "Gió Nam", isActive: true, amount: d(0), count: 0 },
      { name: "Hoàng Hôn", isActive: false, amount: d(10_000), count: 1 },
    ]);
    expect(sheet.rows.map((r) => text(r.cells[0]!))).toEqual([
      "Ánh Dương",
      "Sao Mai",
      "Hoàng Hôn",
      "Gió Nam",
      "Tổng",
    ]);
    expect(text(sheet.rows[2]!.cells[1]!)).toBe("Ngừng hoạt động");
    expect(text(sheet.rows[0]!.cells[1]!)).toBe("Đang hoạt động");
    expect((sheet.rows[4]!.cells[3] as { value: number }).value).toBe(110_000);
  });

  it("sheet 4: môn có đơn và môn 0 ₫, dòng Tổng", () => {
    const sheet = sportSheet([
      { name: "Cầu lông", amount: d(0), count: 0 },
      { name: "Pickleball", amount: d(300_000), count: 3 },
    ]);
    expect(sheet.rows.map((r) => text(r.cells[0]!))).toEqual(["Pickleball", "Cầu lông", "Tổng"]);
    expect((sheet.rows[2]!.cells[2] as { value: number }).value).toBe(300_000);
  });

  const occ = (over: Partial<OccupancyCore> = {}): OccupancyCore => ({
    from: "2026-11-29",
    to: "2026-12-05",
    activeCourtCount: 2,
    hasActiveCourts: true,
    hasBookings: true,
    hours: [
      { hour: 6, label: "06:00", bookedMinutes: 10, capacityMinutes: 100, rate: 10 },
      { hour: 7, label: "07:00", bookedMinutes: 0, capacityMinutes: 0, rate: null },
      { hour: 18, label: "18:00", bookedMinutes: 100, capacityMinutes: 100, rate: 100 },
    ],
    total: { bookedMinutes: 110, capacityMinutes: 200, rate: 55 },
    ...over,
  });

  it("sheet 5: khung đóng cửa ghi 'Đóng cửa', Trung bình = total.rate", () => {
    const sheet = occupancySheet(occ());
    expect(sheet.rows).toHaveLength(4);
    expect(texts(sheet.rows[0]!.cells)).toEqual(["06:00", 10, 100, 10]);
    expect(texts(sheet.rows[1]!.cells)).toEqual(["07:00", "Đóng cửa", "Đóng cửa", "Đóng cửa"]);
    expect(texts(sheet.rows[3]!.cells)).toEqual(["Trung bình", 110, 200, 55]);
    expect(sheet.rows[3]!.bold).toBe(true);
  });

  it("sheet 5: không có sân hoạt động → một dòng chú thích, không Trung bình", () => {
    const sheet = occupancySheet(occ({ hasActiveCourts: false, hours: [], activeCourtCount: 0 }));
    expect(sheet.rows).toHaveLength(1);
    expect(text(sheet.rows[0]!.cells[0]!)).toBe("Không có sân đang hoạt động trong phạm vi này");
  });
});

describe("excel-export TC-B22..B24: sheet Thông tin và chuỗi từ người dùng", () => {
  const NOW = new Date("2026-12-05T03:00:00.000Z");
  const all = (s: ReturnType<typeof infoSheet>) =>
    s.rows.flatMap((r) => r.cells.map((c) => text(c))).filter((x): x is string => x !== null);

  it("nội dung bắt buộc", () => {
    const sheet = infoSheet({
      query: {
        from: "2026-12-01",
        to: "2026-12-31",
        venueId: 2,
        courtId: 5,
        status: BookingStatus.CANCELLED,
        q: "an",
      },
      venueName: "CLB Sao Mai",
      count: 0,
      now: NOW,
      isDemo: false,
    });
    const lines = all(sheet).join("\n");
    expect(lines).toContain("01/12/2026 – 31/12/2026");
    expect(lines).toContain("CLB Sao Mai");
    expect(lines).toContain("0 đơn");
    expect(lines).toContain("Xuất lúc 05/12/2026 10:00 (giờ Việt Nam)");
    expect(lines).toContain("tạm tính theo ngày chơi, gồm đơn chưa diễn ra".replace("t", "T"));
    expect(lines).toContain("giờ mở cửa và sân con đang hoạt động hiện tại");
    expect(lines).toContain("không áp trạng thái, từ khoá khách, sân con");
    expect(lines).toContain("trạng thái: Đã huỷ");
    expect(lines).toContain("từ khoá khách: an");
    expect(lines).toContain("mã sân con: 5");
  });

  it("không có cụm → 'Tất cả cụm'", () => {
    const s = infoSheet({
      query: { from: "2026-12-01", to: "2026-12-31" },
      venueName: null,
      count: 3,
      now: NOW,
      isDemo: false,
    });
    expect(all(s)).toContain("Tất cả cụm");
    expect(all(s).join("\n")).toContain("3 đơn");
  });

  it("TC-B23: chỉ bản demo mới có dòng 'Bản demo: chỉ dữ liệu mẫu'; không còn ghi chú che liên hệ", () => {
    const base = {
      query: { from: "2026-12-01", to: "2026-12-31" },
      venueName: null,
      count: 0,
      now: NOW,
    } as const;
    const demo = all(infoSheet({ ...base, isDemo: true })).join("\n");
    const normal = all(infoSheet({ ...base, isDemo: false })).join("\n");
    expect(demo).toContain("Bản demo: chỉ dữ liệu mẫu");
    expect(normal.toLowerCase()).not.toContain("demo");
    expect(`${demo}${normal}`.toLowerCase()).not.toContain("che");
  });

  it("TC-B24: giá trị lọc q độc vẫn là ô chữ", () => {
    const s = infoSheet({
      query: { from: "2026-12-01", to: "2026-12-31", q: "=1+1" },
      venueName: "=cmd",
      count: 0,
      now: NOW,
      isDemo: false,
    });
    for (const r of s.rows)
      for (const c of r.cells) expect(c === null || c.kind === "text").toBe(true);
    expect(all(s).join("\n")).toContain("=1+1");
  });

  it("textCell: rỗng → null; bỏ ký tự điều khiển; không nhận số / công thức", () => {
    expect(textCell("")).toBeNull();
    expect(textCell(null)).toBeNull();
    expect(textCell(undefined)).toBeNull();
    expect(textCell("a\u0000b")).toEqual({ kind: "text", value: "ab" });
    expect(textCell("=1+1")).toEqual({ kind: "text", value: "=1+1" });
    expect(dateCell("2026-12-05")).toMatchObject({ kind: "date" });
  });
});
