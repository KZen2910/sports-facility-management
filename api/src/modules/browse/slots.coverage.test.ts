import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type ScanResult, scanSources } from "../../../test/slotsCoverageScan";

// Chống quên phát sự kiện lưới giờ trống (design realtime-slots 2.4): quét AST mọi lệnh GHI vào
// bookings, recurring_bookings, courts, venues, sports, price_rules và mọi lời gọi publishSlots.
// Thêm lệnh ghi mới mà không khai báo ở đây → test đỏ, buộc người sửa quyết định "phát" hay "miễn".

// `exempt` + `callers`: helper được miễn vì bên gọi (điểm phát) phát sau commit; danh sách bên gọi phải
// khớp CHÍNH XÁC các hàm gọi nó trong mã và mỗi bên gọi phải là điểm phát. `exempt` + `entry`: hàm vào
// (route gọi thẳng) được miễn vì lý do nghiệp vụ, không có bên gọi nào cần phát.
type Site = {
  file: string;
  fn: string;
  publishPoint?: number;
  exempt?: string;
  callers?: string[];
  entry?: true;
};

// Điểm phát: số thứ tự theo bảng ở design 2.4 (file tính từ api/src)
const PUBLISH_POINTS: Record<number, { file: string; fn: string }> = {
  1: { file: "modules/bookings/booking.service.ts", fn: "createBooking" },
  2: { file: "modules/recurring/recurring.service.ts", fn: "createRecurring" },
  3: { file: "modules/bookings/booking.cancel.service.ts", fn: "cancelBooking" },
  4: { file: "modules/bookings/booking.cancel.service.ts", fn: "cancelBookingAsAdmin" },
  5: { file: "modules/recurring/recurring.cancel.service.ts", fn: "cancelRecurring" },
  6: { file: "modules/recurring/recurring.cancel.service.ts", fn: "cancelRecurringAsAdmin" },
  7: { file: "modules/people/people.customer.service.ts", fn: "setCustomerStatus" },
  8: { file: "modules/pricing/pricing.service.ts", fn: "saveDay" },
  9: { file: "modules/pricing/pricing.service.ts", fn: "copyDays" },
  10: { file: "modules/pricing/pricing.service.ts", fn: "copyToCourts" },
  11: { file: "modules/venues/venue.service.ts", fn: "updateVenue" },
  12: { file: "modules/venues/venue.service.ts", fn: "setVenueStatus" },
  13: { file: "modules/courts/court.service.ts", fn: "createCourt" },
  14: { file: "modules/courts/court.service.ts", fn: "updateCourt" },
  15: { file: "modules/courts/court.service.ts", fn: "setCourtStatus" },
  16: { file: "modules/sports/sport.service.ts", fn: "setSportStatus" },
  17: { file: "modules/admin-imports/imports.service.ts", fn: "confirmImport" },
  // admin-calendar-dnd 2.6: dời đơn và hoàn tác phát ngày cũ + ngày mới (kind "venueDates")
  18: { file: "modules/bookings/booking.move.service.ts", fn: "moveBooking" },
  19: { file: "modules/bookings/booking.move.service.ts", fn: "undoMove" },
  // ux-power 2.5: hoàn tác huỷ đưa đơn về giữ chỗ → ô trống thành đã đặt (BR-15). Hoàn tác check-in
  // và check-in KHÔNG phát (đơn vẫn giữ chỗ).
  20: { file: "modules/bookings/booking.undo.service.ts", fn: "undoCancel" },
};

// Mọi hàm có lệnh ghi: hoặc là điểm phát, hoặc được miễn kèm lý do
const WRITE_SITES: Site[] = [
  { file: "modules/bookings/booking.service.ts", fn: "createBooking", publishPoint: 1 },
  {
    file: "modules/recurring/recurring.service.ts",
    fn: "insertSeries",
    exempt: "chạy trong transaction của createRecurring; điểm 2 phát sau commit",
    callers: ["modules/recurring/recurring.service.ts::createRecurring"],
  },
  {
    file: "modules/bookings/booking.cancel.service.ts",
    fn: "cancelOne",
    exempt:
      "lõi huỷ một đơn; điểm 3 (cancelBooking) và 4 (cancelBookingAsAdmin) phát sau khi lõi trả về",
    callers: [
      "modules/bookings/booking.cancel.service.ts::cancelBooking",
      "modules/bookings/booking.cancel.service.ts::cancelBookingAsAdmin",
    ],
  },
  {
    file: "modules/bookings/booking.cancel.service.ts",
    fn: "cancelUpcomingOfCustomerAsAdmin",
    exempt: "chạy TRONG transaction của setCustomerStatus; điểm 7 phát sau commit (không tự phát)",
    callers: ["modules/people/people.customer.service.ts::setCustomerStatus"],
  },
  {
    file: "modules/bookings/booking.checkin.service.ts",
    fn: "checkInBooking",
    exempt: "check-in đổi CONFIRMED sang CHECKED_IN: ô vẫn là Đã đặt, lưới không đổi",
    entry: true,
  },
  {
    file: "modules/recurring/recurring.cancel.service.ts",
    fn: "cancelSeries",
    exempt: "lõi huỷ chuỗi; điểm 5 và 6 phát sau khi lõi trả về",
    callers: [
      "modules/recurring/recurring.cancel.service.ts::cancelRecurring",
      "modules/recurring/recurring.cancel.service.ts::cancelRecurringAsAdmin",
    ],
  },
  { file: "modules/admin-imports/imports.service.ts", fn: "confirmImport", publishPoint: 17 },
  {
    file: "modules/bookings/booking.move.service.ts",
    fn: "writeMove",
    exempt: "ghi đơn + lịch sử trong transaction của moveBooking; điểm 18 phát sau commit",
    callers: ["modules/bookings/booking.move.service.ts::moveBooking"],
  },
  { file: "modules/bookings/booking.move.service.ts", fn: "undoMove", publishPoint: 19 },
  { file: "modules/bookings/booking.undo.service.ts", fn: "undoCancel", publishPoint: 20 },
  {
    file: "modules/bookings/booking.undo.service.ts",
    fn: "undoCheckIn",
    exempt: "hoàn tác check-in đổi CHECKED_IN về CONFIRMED: ô vẫn là Đã đặt, lưới không đổi",
    entry: true,
  },
  { file: "modules/courts/court.service.ts", fn: "createCourt", publishPoint: 13 },
  { file: "modules/courts/court.service.ts", fn: "updateCourt", publishPoint: 14 },
  { file: "modules/courts/court.service.ts", fn: "setCourtStatus", publishPoint: 15 },
  {
    file: "modules/pricing/pricing.write.ts",
    fn: "deleteRulesByPk",
    exempt:
      "helper trong transaction của saveDay / copyDays / copyToCourts (điểm 8, 9, 10) và confirmImport của nhập Excel (điểm 17)",
    callers: [
      "modules/pricing/pricing.service.ts::saveDay",
      "modules/pricing/pricing.service.ts::copyDays",
      "modules/pricing/pricing.service.ts::copyToCourts",
      "modules/admin-imports/imports.service.ts::confirmImport",
    ],
  },
  {
    file: "modules/pricing/pricing.write.ts",
    fn: "createRules",
    exempt:
      "helper trong transaction của saveDay / copyDays / copyToCourts (điểm 8, 9, 10) và confirmImport của nhập Excel (điểm 17)",
    callers: [
      "modules/pricing/pricing.service.ts::saveDay",
      "modules/pricing/pricing.service.ts::copyDays",
      "modules/pricing/pricing.service.ts::copyToCourts",
      "modules/admin-imports/imports.service.ts::confirmImport",
    ],
  },
  {
    file: "modules/sports/sport.service.ts",
    fn: "createSport",
    exempt: "môn mới chưa có sân nên chưa có người xem",
    entry: true,
  },
  {
    file: "modules/sports/sport.service.ts",
    fn: "updateSport",
    exempt: "tên môn lấy từ trang ISR; lưới chỉ có sportId",
    entry: true,
  },
  { file: "modules/sports/sport.service.ts", fn: "setSportStatus", publishPoint: 16 },
  {
    file: "modules/venues/venue.service.ts",
    fn: "createVenue",
    exempt: "cụm mới chưa có người xem",
    entry: true,
  },
  { file: "modules/venues/venue.service.ts", fn: "updateVenue", publishPoint: 11 },
  { file: "modules/venues/venue.service.ts", fn: "setVenueStatus", publishPoint: 12 },
];

const keyOf = (s: { file: string; fn: string }) => `${s.file}::${s.fn}`;
const SRC_ROOT = join(__dirname, "..", "..");
const TRACKED = new Set(WRITE_SITES.filter((s) => s.callers).map((s) => s.fn));
const POINT_KEYS = new Set(Object.values(PUBLISH_POINTS).map(keyOf));

// --- Bộ kiểm thuần: trả danh sách vi phạm (rỗng = đạt); test đối chứng cấp file giả cho từng lỗ ---

// 1. Hàm có lệnh ghi (Prisma, SQL thô, ghi lồng qua quan hệ) mà chưa khai báo
const undeclaredWrites = (scan: ScanResult, sites: Site[]): string[] => {
  const declared = new Set(sites.map(keyOf));
  return [
    ...new Set(
      scan.writes.filter((w) => !declared.has(keyOf(w))).map((w) => `${keyOf(w)} (${w.what})`),
    ),
  ];
};

// 2. Helper được miễn: bên gọi thực tế phải khớp danh sách khai báo, và mỗi bên gọi là điểm phát
const callerViolations = (scan: ScanResult, sites: Site[], pointKeys: Set<string>): string[] => {
  const out: string[] = [];
  for (const site of sites.filter((x) => x.callers)) {
    const actual = new Set(
      scan.calls.filter((c) => c.callee === site.fn && keyOf(c) !== keyOf(site)).map(keyOf),
    );
    const declared = new Set(site.callers);
    for (const caller of actual) {
      if (!declared.has(caller)) out.push(`${keyOf(site)} được gọi từ ${caller} chưa khai báo`);
    }
    for (const caller of declared) {
      if (!actual.has(caller))
        out.push(`${keyOf(site)} khai báo bên gọi ${caller} nhưng mã không gọi`);
      if (!pointKeys.has(caller)) out.push(`${caller} (gọi ${site.fn}) không phải điểm phát`);
    }
  }
  return out;
};

// 3. publishSlots không nằm trong callback $transaction / withDeadlockRetry và đứng SAU lời gọi cuối
const placementViolations = (scan: ScanResult): string[] =>
  scan.publishes
    .filter((p) => p.insideTransaction || !p.afterTransactions)
    .map(
      (p) =>
        `${keyOf(p)} ${p.insideTransaction ? "trong callback transaction" : "trước transaction"}`,
    );

describe("slots.coverage: không quên phát sự kiện lưới giờ", () => {
  const scan = scanSources(SRC_ROOT, TRACKED);

  it("realtime-slots TC-C01, TC-C02: mọi lệnh ghi Prisma, SQL thô và ghi lồng đều được khai báo", () => {
    expect(undeclaredWrites(scan, WRITE_SITES)).toEqual([]);
    // Bộ quét có thấy cả SQL thô (INSERT INTO price_rules) và lệnh Prisma
    expect(scan.writes.some((w) => w.what.startsWith("raw:price_rules"))).toBe(true);
    expect(scan.writes.some((w) => w.what === "booking.create")).toBe(true);
  });

  it("realtime-slots TC-C03: bộ quét báo đỏ, nêu file và hàm, khi có lệnh ghi chưa khai báo (Prisma, SQL thô, ghi lồng)", () => {
    const found = withFakeSource(
      [
        "export const moveBooking = async (id: number) => {",
        "  await prisma.booking.update({ where: { id }, data: {} });",
        "  await prisma.$executeRaw`UPDATE courts SET name = 'a'`;",
        "  await tx.user.update({ where: { id }, data: { bookings: { create: { x: 1 } } } });",
        "};",
      ],
      (fake) => undeclaredWrites(fake, WRITE_SITES),
    );
    expect(found).toEqual([
      "modules/x.service.ts::moveBooking (booking.update)",
      "modules/x.service.ts::moveBooking (raw:courts)",
      "modules/x.service.ts::moveBooking (nested:bookings.create)",
    ]);
  });

  it("realtime-slots TC-C04: hàm điểm phát có gọi publishSlots; mục miễn có lý do; không mục thừa", () => {
    const written = new Set(scan.writes.map(keyOf));
    const called = new Set(scan.publishes.map(keyOf));
    for (const site of WRITE_SITES) {
      expect(written.has(keyOf(site)), `mục thừa: ${keyOf(site)}`).toBe(true);
      if (site.publishPoint !== undefined) {
        const point = PUBLISH_POINTS[site.publishPoint];
        expect(point && keyOf(point)).toBe(keyOf(site));
        expect(called.has(keyOf(site)), `thiếu publishSlots: ${keyOf(site)}`).toBe(true);
        expect(site.exempt).toBeUndefined();
      } else {
        expect((site.exempt ?? "").trim().length).toBeGreaterThan(10);
        // Miễn phải có lý do cấu trúc: bên gọi là điểm phát, hoặc là hàm vào có lý do nghiệp vụ
        expect(Boolean(site.entry) !== Boolean(site.callers?.length), keyOf(site)).toBe(true);
      }
    }
  });

  it("realtime-slots TC-C04 (bên gọi): helper được miễn chỉ được gọi từ điểm phát đã khai báo", () => {
    expect(callerViolations(scan, WRITE_SITES, POINT_KEYS)).toEqual([]);
  });

  it("realtime-slots TC-C04 (đối chứng bên gọi): bên gọi lạ, bên gọi khai báo thừa, bên gọi không phải điểm phát đều bị bắt", () => {
    const sites: Site[] = [
      {
        file: "modules/x.service.ts",
        fn: "helper",
        exempt: "helper dùng trong test đối chứng",
        callers: ["modules/x.service.ts::good", "modules/x.service.ts::ghost"],
      },
    ];
    const found = withFakeSource(
      [
        "export const helper = async () => { await prisma.booking.update({ where: {}, data: {} }); };",
        "export const good = async () => { await helper(); };",
        "export const stranger = async () => { await helper(); };",
      ],
      (fake) => callerViolations(fake, sites, new Set(["modules/x.service.ts::good"])),
    );
    expect(found).toEqual([
      "modules/x.service.ts::helper được gọi từ modules/x.service.ts::stranger chưa khai báo",
      "modules/x.service.ts::helper khai báo bên gọi modules/x.service.ts::ghost nhưng mã không gọi",
      "modules/x.service.ts::ghost (gọi helper) không phải điểm phát",
    ]);
  });

  it("realtime-slots TC-C05: publishSlots không trong callback $transaction / withDeadlockRetry và đứng sau lời gọi cuối", () => {
    expect(scan.publishes.length).toBeGreaterThan(0);
    expect(placementViolations(scan)).toEqual([]);
  });

  it("realtime-slots TC-C05 (đối chứng vị trí): phát trong callback, hoặc trước withDeadlockRetry cuối bị bắt", () => {
    const found = withFakeSource(
      [
        "export const inside = async () => {",
        "  await prisma.$transaction(async (tx) => { publishSlots({ kind: 'venue', venueId: 1 }); });",
        "};",
        "export const before = async () => {",
        "  publishSlots({ kind: 'venue', venueId: 1 });",
        "  await withDeadlockRetry(() => prisma.$transaction(async () => 1));",
        "};",
        "export const ok = async () => {",
        "  await withDeadlockRetry(() => prisma.$transaction(async () => 1));",
        "  publishSlots({ kind: 'venue', venueId: 1 });",
        "};",
      ],
      placementViolations,
    );
    expect(found).toEqual([
      "modules/x.service.ts::inside trong callback transaction",
      "modules/x.service.ts::before trước transaction",
    ]);
  });

  it("realtime-slots TC-C06: đủ 20 điểm phát, mỗi hàm đúng 1 lời gọi, không lời gọi ngoài bảng", () => {
    expect(Object.keys(PUBLISH_POINTS)).toHaveLength(20);
    for (const [n, point] of Object.entries(PUBLISH_POINTS)) {
      const calls = scan.publishes.filter((p) => keyOf(p) === keyOf(point));
      expect(calls, `điểm ${n} ${keyOf(point)}`).toHaveLength(1);
    }
    expect(scan.publishes).toHaveLength(20);
  });

  it("giới hạn đã biết: chỉ quét ghi lồng dạng literal và lời gọi helper theo tên", () => {
    // Ghi lồng dựng ở biến rồi truyền vào, hoặc helper gọi qua bí danh khác tên, không thấy được:
    // bù bằng test int của từng điểm phát (slots.publish.int.test.ts) và review khi thêm lệnh ghi.
    const found = withFakeSource(
      [
        "export const sneaky = async () => {",
        "  const nested = { create: { x: 1 } };",
        "  await tx.user.update({ where: {}, data: { bookings: nested } });",
        "};",
      ],
      (fake) => undeclaredWrites(fake, WRITE_SITES),
    );
    expect(found).toEqual([]);
  });
});

// Dựng thư mục nguồn giả với một file modules/x.service.ts rồi chạy bộ kiểm
function withFakeSource<T>(lines: string[], check: (scan: ScanResult) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "slots-scan-"));
  try {
    mkdirSync(join(dir, "modules"));
    writeFileSync(join(dir, "modules", "x.service.ts"), lines.join("\n"));
    return check(scanSources(dir, new Set([...TRACKED, "helper"])));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
