import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type ScanResult, scanSources } from "../../../test/slotsCoverageScan";

// Chống quên phát sự kiện lưới giờ trống (design realtime-slots 2.4): quét AST mọi lệnh GHI vào
// bookings, recurring_bookings, courts, venues, sports, price_rules và mọi lời gọi publishSlots.
// Thêm lệnh ghi mới mà không khai báo ở đây → test đỏ, buộc người sửa quyết định "phát" hay "miễn".

type Site = { file: string; fn: string; publishPoint?: number; exempt?: string };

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
};

// Mọi hàm có lệnh ghi: hoặc là điểm phát, hoặc được miễn kèm lý do
const WRITE_SITES: Site[] = [
  { file: "modules/bookings/booking.service.ts", fn: "createBooking", publishPoint: 1 },
  {
    file: "modules/recurring/recurring.service.ts",
    fn: "insertSeries",
    exempt: "chạy trong transaction của createRecurring; điểm 2 phát sau commit",
  },
  {
    file: "modules/bookings/booking.cancel.service.ts",
    fn: "cancelOne",
    exempt:
      "lõi huỷ một đơn; điểm 3 (cancelBooking) và 4 (cancelBookingAsAdmin) phát sau khi lõi trả về",
  },
  {
    file: "modules/bookings/booking.cancel.service.ts",
    fn: "cancelUpcomingOfCustomerAsAdmin",
    exempt: "chạy TRONG transaction của setCustomerStatus; điểm 7 phát sau commit (không tự phát)",
  },
  {
    file: "modules/bookings/booking.checkin.service.ts",
    fn: "checkInBooking",
    exempt: "check-in đổi CONFIRMED sang CHECKED_IN: ô vẫn là Đã đặt, lưới không đổi",
  },
  {
    file: "modules/recurring/recurring.cancel.service.ts",
    fn: "cancelSeries",
    exempt: "lõi huỷ chuỗi; điểm 5 và 6 phát sau khi lõi trả về",
  },
  { file: "modules/courts/court.service.ts", fn: "createCourt", publishPoint: 13 },
  { file: "modules/courts/court.service.ts", fn: "updateCourt", publishPoint: 14 },
  { file: "modules/courts/court.service.ts", fn: "setCourtStatus", publishPoint: 15 },
  {
    file: "modules/pricing/pricing.service.ts",
    fn: "deleteRulesByPk",
    exempt: "helper trong transaction của saveDay / copyDays / copyToCourts (điểm 8, 9, 10)",
  },
  {
    file: "modules/pricing/pricing.service.ts",
    fn: "createRules",
    exempt: "helper trong transaction của saveDay / copyDays / copyToCourts (điểm 8, 9, 10)",
  },
  {
    file: "modules/sports/sport.service.ts",
    fn: "createSport",
    exempt: "môn mới chưa có sân nên chưa có người xem",
  },
  {
    file: "modules/sports/sport.service.ts",
    fn: "updateSport",
    exempt: "tên môn lấy từ trang ISR; lưới chỉ có sportId",
  },
  { file: "modules/sports/sport.service.ts", fn: "setSportStatus", publishPoint: 16 },
  {
    file: "modules/venues/venue.service.ts",
    fn: "createVenue",
    exempt: "cụm mới chưa có người xem",
  },
  { file: "modules/venues/venue.service.ts", fn: "updateVenue", publishPoint: 11 },
  { file: "modules/venues/venue.service.ts", fn: "setVenueStatus", publishPoint: 12 },
];

const keyOf = (s: { file: string; fn: string }) => `${s.file}::${s.fn}`;
const SRC_ROOT = join(__dirname, "..", "..");

// Hàm có lệnh ghi mà chưa khai báo (rỗng = đạt)
const undeclaredWrites = (scan: ScanResult, sites: Site[]): string[] => {
  const declared = new Set(sites.map(keyOf));
  return [
    ...new Set(
      scan.writes.filter((w) => !declared.has(keyOf(w))).map((w) => `${keyOf(w)} (${w.what})`),
    ),
  ];
};

describe("slots.coverage: không quên phát sự kiện lưới giờ", () => {
  const scan = scanSources(SRC_ROOT);

  it("realtime-slots TC-C01, TC-C02: mọi lệnh ghi Prisma và SQL thô vào các bảng của lưới đều được khai báo", () => {
    expect(undeclaredWrites(scan, WRITE_SITES)).toEqual([]);
    // Bộ quét có thấy cả SQL thô (INSERT INTO price_rules) và lệnh Prisma
    expect(scan.writes.some((w) => w.what.startsWith("raw:price_rules"))).toBe(true);
    expect(scan.writes.some((w) => w.what === "booking.create")).toBe(true);
  });

  it("realtime-slots TC-C03: bộ quét báo đỏ, nêu file và hàm, khi có lệnh ghi chưa khai báo", () => {
    const dir = mkdtempSync(join(tmpdir(), "slots-scan-"));
    try {
      mkdirSync(join(dir, "modules"));
      writeFileSync(
        join(dir, "modules", "x.service.ts"),
        [
          "export const moveBooking = async (id: number) => {",
          "  await prisma.booking.update({ where: { id }, data: {} });",
          "  await prisma.$executeRaw`UPDATE courts SET name = 'a'`;",
          "};",
        ].join("\n"),
      );
      const found = undeclaredWrites(scanSources(dir), WRITE_SITES);
      expect(found).toEqual([
        "modules/x.service.ts::moveBooking (booking.update)",
        "modules/x.service.ts::moveBooking (raw:courts)",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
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
      }
    }
  });

  it("realtime-slots TC-C05: publishSlots không nằm trong callback $transaction / withDeadlockRetry", () => {
    expect(scan.publishes.length).toBeGreaterThan(0);
    expect(scan.publishes.filter((p) => p.insideTransaction).map(keyOf)).toEqual([]);
  });

  it("realtime-slots TC-C06: đủ 16 điểm phát, mỗi hàm đúng 1 lời gọi, không lời gọi ngoài bảng", () => {
    expect(Object.keys(PUBLISH_POINTS)).toHaveLength(16);
    for (const [n, point] of Object.entries(PUBLISH_POINTS)) {
      const calls = scan.publishes.filter((p) => keyOf(p) === keyOf(point));
      expect(calls, `điểm ${n} ${keyOf(point)}`).toHaveLength(1);
    }
    expect(scan.publishes).toHaveLength(16);
  });
});
