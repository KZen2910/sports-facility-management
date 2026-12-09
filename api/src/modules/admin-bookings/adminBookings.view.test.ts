import { vnDateRange, weekStartOf } from "../../utils/time";
import { afterEach, describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import {
  type AdminBookingDetailRow,
  customerSearch,
  rangeDays,
  resolveRange,
  toAdminBookingDetail,
  toAdminBookingItem,
  weekRange,
} from "./adminBookings.view";

// admin-bookings TC-081, TC-082, TC-084. Hàm thuần, chạy dưới nhiều TZ của máy (UTC,
// America/New_York): kết quả phải giống hệt.

const TZS = ["UTC", "America/New_York", "Asia/Ho_Chi_Minh"];
const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});
const underEachTz = <T>(fn: () => T): T[] =>
  TZS.map((tz) => {
    process.env["TZ"] = tz;
    return fn();
  });

describe("TC-081: vnDateRange, rangeDays, weekStartOf, weekRange (mọi TZ)", () => {
  it("vnDateRange 1 ngày = [00:00 VN, 24:00 VN)", () => {
    for (const r of underEachTz(() => vnDateRange("2026-11-23", "2026-11-23"))) {
      expect(r).toEqual({
        gte: new Date("2026-11-22T17:00:00.000Z"),
        lt: new Date("2026-11-23T17:00:00.000Z"),
      });
    }
  });

  it("rangeDays tính cả hai đầu; qua năm nhuận", () => {
    expect(underEachTz(() => rangeDays("2026-11-23", "2027-02-22"))).toEqual([92, 92, 92]);
    expect(rangeDays("2028-02-01", "2028-03-01")).toBe(30);
    expect(rangeDays("2026-11-23", "2026-11-23")).toBe(1);
  });

  it("weekStartOf: 23/11–29/11 → 2026-11-23; Thứ Năm 01/01/2026; Chủ Nhật 03/01/2027", () => {
    const days = ["23", "24", "25", "26", "27", "28", "29"].map((d) => `2026-11-${d}`);
    for (const res of underEachTz(() => days.map(weekStartOf))) {
      expect(new Set(res)).toEqual(new Set(["2026-11-23"]));
    }
    expect(underEachTz(() => weekStartOf("2026-01-01"))).toEqual(Array(3).fill("2025-12-29"));
    expect(underEachTz(() => weekStartOf("2027-01-03"))).toEqual(Array(3).fill("2026-12-28"));
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30");
    expect(weekStartOf("2000-01-01")).toBe("1999-12-27");
    expect(weekStartOf("2099-12-31")).toBe("2099-12-28");
  });

  it("weekRange: 7 ngày, lt − gte = 7 × 24 giờ", () => {
    for (const r of underEachTz(() => weekRange("2026-11-23"))) {
      expect(r.days).toEqual([
        "2026-11-23",
        "2026-11-24",
        "2026-11-25",
        "2026-11-26",
        "2026-11-27",
        "2026-11-28",
        "2026-11-29",
      ]);
      expect(r.gte.toISOString()).toBe("2026-11-22T17:00:00.000Z");
      expect(r.lt.toISOString()).toBe("2026-11-29T17:00:00.000Z");
    }
  });

  it("resolveRange: mặc định hôm nay +6; chỉ from → +6; chỉ to → −6 (Q-QA-02, Q-QA-09)", () => {
    expect(resolveRange(undefined, undefined, "2026-11-23")).toEqual({
      from: "2026-11-23",
      to: "2026-11-29",
    });
    expect(resolveRange("2026-12-01", undefined, "x")).toEqual({
      from: "2026-12-01",
      to: "2026-12-07",
    });
    expect(resolveRange(undefined, "2026-12-07", "x")).toEqual({
      from: "2026-12-01",
      to: "2026-12-07",
    });
    expect(resolveRange("2099-12-31", undefined, "x").to).toBe("2100-01-06");
    expect(resolveRange(undefined, "2000-01-01", "x").from).toBe("1999-12-26");
  });
});

describe("TC-082: customerSearch (Q7, Q-QA-03, Q-QA-08)", () => {
  it.each([
    ["0901 234", "0901234"],
    ["0901.234-5", "09012345"],
    ["+84901234", "0901234"],
    ["+84 90 123", "090123"],
    ["84901234567", "0901234567"],
    ["84912", "84912"],
    ["8490123456", "8490123456"],
    ["849012345678", "849012345678"],
    ["90", "90"],
    ["An", null],
    ["50%_off", null],
    ["a\\b", null],
    ["+84", null],
  ])("%j → phoneDigits %j", (q, phone) => {
    expect(customerSearch(q).phoneDigits).toBe(phone);
  });

  it("text thoát % _ \\ cho LIKE", () => {
    expect(customerSearch("50%_off").text).toBe("50\\%\\_off");
    expect(customerSearch("a\\b").text).toBe("a\\\\b");
    expect(customerSearch("Nguyễn Văn").text).toBe("Nguyễn Văn");
  });
});

// ----- TC-084: item, chi tiết -----

const ITEM_KEYS = [
  "court",
  "createdAt",
  "customer",
  "date",
  "endAt",
  "endTime",
  "id",
  "recurring",
  "sport",
  "startAt",
  "startTime",
  "status",
  "totalPrice",
  "venue",
];
const DETAIL_KEYS = [
  ...ITEM_KEYS,
  "cancelReason",
  "cancellable",
  "cancelledAt",
  "cancelledBy",
  "cancelledByUser",
  "checkedInAt",
  "checkedInBy",
  "movable",
  "moves",
  "statusEvents",
].sort();

const NOW = new Date("2026-11-23T02:00:00.000Z");
const row = (over: Partial<AdminBookingDetailRow> = {}): AdminBookingDetailRow => ({
  id: 123,
  startAt: new Date("2026-11-28T11:00:00.000Z"),
  endAt: new Date("2026-11-28T12:30:00.000Z"),
  totalPrice: new Prisma.Decimal(450000),
  status: BookingStatus.CONFIRMED,
  createdAt: new Date("2026-11-20T03:15:00.000Z"),
  court: {
    id: 5,
    name: "Sân 1",
    isActive: true,
    sport: { id: 2, name: "Pickleball" },
    venue: { id: 2, slug: "cum-abc", name: "Cụm ABC", isActive: true },
  },
  userId: 40,
  user: { name: "Nguyễn Văn An", phone: "0901234567", email: "an@example.com" },
  recurring: null,
  checkedInAt: null,
  checkedInById: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  cancelledById: null,
  ...over,
});

describe("TC-084: toAdminBookingItem", () => {
  it("đơn lẻ D123 đúng hình dạng design 2.3, không email", () => {
    const item = toAdminBookingItem(row());
    expect(item).toEqual({
      id: 123,
      date: "2026-11-28",
      startAt: "2026-11-28T11:00:00.000Z",
      endAt: "2026-11-28T12:30:00.000Z",
      startTime: "18:00",
      endTime: "19:30",
      status: "CONFIRMED",
      totalPrice: "450000",
      createdAt: "2026-11-20T03:15:00.000Z",
      venue: { id: 2, slug: "cum-abc", name: "Cụm ABC", isActive: true },
      court: { id: 5, name: "Sân 1", isActive: true },
      sport: { id: 2, name: "Pickleball" },
      customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
      recurring: null,
    });
    expect(Object.keys(item).sort()).toEqual(ITEM_KEYS);
  });

  it("buổi 3/8 (theo ngày); 23:00–24:00 → endTime 24:00, date đúng ngày VN; phone null", () => {
    const r = row({
      startAt: new Date("2026-11-24T11:00:00.000Z"),
      endAt: new Date("2026-11-24T12:30:00.000Z"),
      recurring: {
        id: 12,
        weeks: 8,
        startDate: new Date("2026-11-10T00:00:00.000Z"),
        dayOfWeek: 2,
        startTime: "18:00",
        endTime: "19:30",
      },
    });
    expect(toAdminBookingItem(r).recurring).toEqual({ id: 12, index: 3, weeks: 8 });
    for (const item of underEachTz(() =>
      toAdminBookingItem(
        row({
          startAt: new Date("2026-11-23T16:00:00.000Z"),
          endAt: new Date("2026-11-23T17:00:00.000Z"),
          user: { name: "K", phone: null, email: "k@x" },
        }),
      ),
    )) {
      expect(item).toMatchObject({
        date: "2026-11-23",
        startTime: "23:00",
        endTime: "24:00",
        customer: { name: "K", phone: null },
      });
    }
  });
});

describe("TC-084: toAdminBookingDetail", () => {
  it("đơn đang xác nhận: tập khoá đúng design 2.4, cancellable true, không id người", () => {
    const d = toAdminBookingDetail(row(), new Map(), null, NOW);
    expect(Object.keys(d).sort()).toEqual(DETAIL_KEYS);
    expect(d).toMatchObject({
      customer: {
        name: "Nguyễn Văn An",
        phone: "0901234567",
        email: "an@example.com",
        contactMasked: false,
      },
      checkedInAt: null,
      checkedInBy: null,
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
      cancelledByUser: null,
      cancellable: true,
      recurring: null,
    });
  });

  it("tên người có / không (id mồ côi → null); chỉ khoá name", () => {
    const names = new Map([[7, "Trần Thị B"]]);
    const d = toAdminBookingDetail(
      row({
        status: BookingStatus.CANCELLED,
        checkedInAt: new Date("2026-11-28T10:52:00.000Z"),
        checkedInById: 7,
        cancelledAt: new Date("2026-11-28T02:00:00.000Z"),
        cancelledBy: CancelActor.ADMIN,
        cancelReason: "Sân 1 hỏng lưới",
        cancelledById: 99,
      }),
      names,
      null,
      NOW,
    );
    expect(d.checkedInBy).toEqual({ name: "Trần Thị B" });
    expect(d.cancelledByUser).toBeNull();
    expect(d.cancellable).toBe(false);
    expect(d).toMatchObject({ cancelledBy: "ADMIN", cancelReason: "Sân 1 hỏng lưới" });
  });

  it("khối chuỗi: cancellableCount, From/To ngày VN; 0 → From/To null", () => {
    const rec = {
      id: 12,
      weeks: 8,
      startDate: new Date("2026-11-10T00:00:00.000Z"),
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
    };
    const r = row({
      startAt: new Date("2026-12-01T11:00:00.000Z"),
      endAt: new Date("2026-12-01T12:30:00.000Z"),
      recurring: rec,
    });
    const d = toAdminBookingDetail(
      r,
      new Map(),
      {
        count: 6,
        minStartAt: new Date("2026-11-24T11:00:00.000Z"),
        maxStartAt: new Date("2026-12-29T11:00:00.000Z"),
      },
      NOW,
    );
    expect(d.recurring).toEqual({
      id: 12,
      index: 4,
      weeks: 8,
      dayOfWeek: 2,
      startTime: "18:00",
      endTime: "19:30",
      cancellableCount: 6,
      cancellableFrom: "2026-11-24",
      cancellableTo: "2026-12-29",
    });
    const none = toAdminBookingDetail(
      r,
      new Map(),
      { count: 0, minStartAt: null, maxStartAt: null },
      NOW,
    );
    expect(none.recurring).toMatchObject({
      cancellableCount: 0,
      cancellableFrom: null,
      cancellableTo: null,
    });
  });
});

describe("C-1: che liên hệ khi người xem là tài khoản demo", () => {
  const demo = (seed: number[]) => ({ isDemo: true, seedUserIds: new Set(seed) });
  it("khách thật: phone, email che; contactMasked true; họ tên giữ nguyên", () => {
    expect(toAdminBookingItem(row(), demo([])).customer).toEqual({
      name: "Nguyễn Văn An",
      phone: "09******67",
      contactMasked: true,
    });
    expect(toAdminBookingDetail(row(), new Map(), null, NOW, demo([])).customer).toEqual({
      name: "Nguyễn Văn An",
      phone: "09******67",
      email: "a***@example.com",
      contactMasked: true,
    });
  });
  it("khách là tài khoản seed hoặc người xem không phải demo → đủ, contactMasked false", () => {
    expect(toAdminBookingDetail(row(), new Map(), null, NOW, demo([40])).customer).toEqual({
      name: "Nguyễn Văn An",
      phone: "0901234567",
      email: "an@example.com",
      contactMasked: false,
    });
    expect(toAdminBookingItem(row()).customer.contactMasked).toBe(false);
  });
});
