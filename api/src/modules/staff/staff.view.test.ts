import { afterEach, describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import {
  type StaffBookingRow,
  type StaffCourtRow,
  buildCourts,
  checkerIdsOf,
  gridBounds,
  summarize,
  toStaffBookingItem,
  todayRange,
} from "./staff.view";

// staff-schedule TC-071, TC-072 (design 2.2): hàm thuần của lịch nhân viên. Chạy dưới nhiều TZ.

const vn = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00.000+07:00`);
const span = (date: string, start: string, minutes: number) => {
  const startAt = vn(date, start);
  return { startAt, endAt: new Date(startAt.getTime() + minutes * 60_000) };
};

const ITEM_KEYS = [
  "checkIn",
  "checkedInAt",
  "checkedInBy",
  "customer",
  "endAt",
  "endTime",
  "id",
  "recurring",
  "startAt",
  "startTime",
  "status",
  "totalPrice",
];

const row = (over: Partial<StaffBookingRow> = {}): StaffBookingRow => ({
  id: 101,
  userId: 40,
  courtId: 5,
  ...span("2026-11-19", "18:00", 90),
  totalPrice: new Prisma.Decimal(270_000),
  status: BookingStatus.CONFIRMED,
  checkedInAt: null,
  checkedInById: null,
  user: { name: "Nguyễn Văn An", phone: "0901234567" },
  recurring: null,
  ...over,
});

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

describe.each(["UTC", "America/New_York", "Asia/Ho_Chi_Minh"])("TZ=%s", (tz) => {
  it("staff-schedule TC-071: todayRange theo ngày VN, biên nửa đêm", () => {
    process.env["TZ"] = tz;
    const day19 = {
      date: "2026-11-19",
      from: new Date("2026-11-18T17:00:00.000Z"),
      to: new Date("2026-11-19T17:00:00.000Z"),
    };
    expect(todayRange(new Date("2026-11-18T17:00:00.000Z"))).toEqual(day19);
    expect(todayRange(new Date("2026-11-19T16:59:59.999Z"))).toEqual(day19);
    expect(todayRange(new Date("2026-11-18T16:59:59.999Z")).date).toBe("2026-11-18");
  });

  it("staff-schedule TC-072: toStaffBookingItem không phụ thuộc TZ", () => {
    process.env["TZ"] = tz;
    const item = toStaffBookingItem(row(), new Map());
    expect(item.startTime).toBe("18:00");
    expect(item.endTime).toBe("19:30");
  });
});

describe("staff-schedule TC-072: gridBounds [Q9]", () => {
  it("không đơn → giờ mở cửa", () => {
    expect(gridBounds("06:00", "22:00", [])).toEqual({ start: 360, end: 1320 });
  });
  it("đơn trước giờ mở / sau giờ đóng → mở rộng", () => {
    expect(gridBounds("06:00", "22:00", [span("2026-11-19", "05:00", 60)]).start).toBe(300);
    expect(gridBounds("06:00", "22:00", [span("2026-11-19", "22:00", 90)]).end).toBe(1410);
  });
  it("đơn kết thúc đúng nửa đêm → 1440", () => {
    expect(gridBounds("06:00", "22:00", [span("2026-11-19", "23:00", 60)]).end).toBe(1440);
    expect(gridBounds("00:00", "24:00", [span("2026-11-19", "00:00", 60)])).toEqual({
      start: 0,
      end: 1440,
    });
  });
});

describe("staff-schedule TC-072: summarize", () => {
  it("0 đơn, 5 đơn (2 CHECKED_IN)", () => {
    expect(summarize([])).toEqual({ total: 0, checkedIn: 0 });
    const { CONFIRMED, CHECKED_IN, PENDING } = BookingStatus;
    expect(
      summarize(
        [CONFIRMED, CHECKED_IN, PENDING, CHECKED_IN, CONFIRMED].map((status) => ({ status })),
      ),
    ).toEqual({ total: 5, checkedIn: 2 });
  });
});

describe("staff-schedule TC-072: toStaffBookingItem", () => {
  it("đơn lẻ: đúng tập khoá, tiền chuỗi, cửa sổ check-in", () => {
    const item = toStaffBookingItem(row(), new Map());
    expect(Object.keys(item).sort()).toEqual(ITEM_KEYS);
    expect(item).toEqual({
      id: 101,
      startAt: "2026-11-19T11:00:00.000Z",
      endAt: "2026-11-19T12:30:00.000Z",
      startTime: "18:00",
      endTime: "19:30",
      status: "CONFIRMED",
      totalPrice: "270000",
      customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
      recurring: null,
      checkIn: { opensAt: "2026-11-19T10:30:00.000Z", closesAt: "2026-11-19T12:30:00.000Z" },
      checkedInAt: null,
      checkedInBy: null,
    });
  });

  it("buổi 3/8 theo ngày (startDate 05/11), phone null, kết thúc 24:00", () => {
    const item = toStaffBookingItem(
      row({
        ...span("2026-11-19", "23:00", 60),
        user: { name: "Khách P", phone: null },
        recurring: { weeks: 8, startDate: new Date("2026-11-05T00:00:00.000Z") },
      }),
      new Map(),
    );
    expect(item.recurring).toEqual({ index: 3, weeks: 8 });
    expect(item.customer).toEqual({ name: "Khách P", phone: null, contactMasked: false });
    expect(item.endTime).toBe("24:00");
  });

  it("CHECKED_IN có / không có tên người check-in", () => {
    const checked = row({
      status: BookingStatus.CHECKED_IN,
      checkedInAt: new Date("2026-11-19T10:52:00.000Z"),
      checkedInById: 7,
    });
    // T3: chỉ tên, không id tài khoản (toEqual chặt: có thêm khoá `id` là fail)
    expect(toStaffBookingItem(checked, new Map([[7, "Nhân viên QA"]])).checkedInBy).toEqual({
      name: "Nhân viên QA",
    });
    const orphan = toStaffBookingItem(checked, new Map());
    expect(orphan.checkedInAt).toBe("2026-11-19T10:52:00.000Z");
    expect(orphan.checkedInBy).toBeNull();
  });

  it("checkerIdsOf: id duy nhất, bỏ null", () => {
    expect(
      checkerIdsOf([
        row({ checkedInById: 7 }),
        row({ checkedInById: null }),
        row({ checkedInById: 7 }),
        row({ checkedInById: 9 }),
      ]),
    ).toEqual([7, 9]);
  });
});

describe("buildCourts (gom đơn theo sân – design 2.3, BR-10)", () => {
  const pickle = { id: 1, name: "Pickleball" };
  const badminton = { id: 2, name: "Cầu lông" };
  const court = (id: number, name: string, isActive = true, sport = pickle): StaffCourtRow => ({
    id,
    name,
    isActive,
    sport,
  });

  it("gom đơn đúng sân, giữ thứ tự đơn; sân ngừng có đơn hiện, không đơn ẩn; sắp môn → tên số → id", () => {
    const courts = [
      court(10, "Sân 10"),
      court(2, "Sân 2"),
      court(3, "Sân 3", false), // ngừng, có đơn → hiện
      court(4, "Sân 4", false), // ngừng, không đơn → ẩn
      court(5, "Sân 1", true, badminton),
    ];
    const rows = [
      row({ id: 201, courtId: 2, ...span("2026-11-19", "08:00", 60) }),
      row({ id: 202, courtId: 3, ...span("2026-11-19", "09:00", 60) }),
      row({ id: 203, courtId: 2, ...span("2026-11-19", "10:00", 60) }),
    ];
    const result = buildCourts(courts, rows, new Map());
    expect(result.map((c) => c.id)).toEqual([5, 2, 3, 10]);
    expect(result.find((c) => c.id === 2)?.bookings.map((b) => b.id)).toEqual([201, 203]);
    expect(result.find((c) => c.id === 3)).toMatchObject({ isActive: false, name: "Sân 3" });
    expect(result.find((c) => c.id === 10)?.bookings).toEqual([]);
    expect(Object.keys(result[0]!).sort()).toEqual(["bookings", "id", "isActive", "name", "sport"]);
    // Không đổi mảng đầu vào
    expect(courts.map((c) => c.id)).toEqual([10, 2, 3, 4, 5]);
  });

  it("không sân / không đơn; đơn có tên người check-in đi qua checkerNames", () => {
    expect(buildCourts([], [], new Map())).toEqual([]);
    expect(buildCourts([court(4, "Sân 4", false)], [], new Map())).toEqual([]);
    const checked = row({
      courtId: 2,
      status: BookingStatus.CHECKED_IN,
      checkedInAt: new Date("2026-11-19T10:52:00.000Z"),
      checkedInById: 7,
    });
    const [c] = buildCourts([court(2, "Sân 2")], [checked], new Map([[7, "Nhân viên QA"]]));
    expect(c?.bookings[0]?.checkedInBy).toEqual({ name: "Nhân viên QA" });
  });
});

describe("admin-bookings C-1: che số điện thoại khi người xem là tài khoản demo", () => {
  const demo = (seed: number[]) => ({ isDemo: true, seedUserIds: new Set(seed) });
  it("khách thật → phone che, contactMasked true; khách seed → đủ", () => {
    expect(toStaffBookingItem(row(), new Map(), demo([])).customer).toEqual({
      name: "Nguyễn Văn An",
      phone: "09******67",
      contactMasked: true,
    });
    expect(toStaffBookingItem(row(), new Map(), demo([40])).customer).toEqual({
      name: "Nguyễn Văn An",
      phone: "0901234567",
      contactMasked: false,
    });
  });
  it("buildCourts truyền người xem xuống từng đơn", () => {
    const sport = { id: 2, name: "Pickleball" };
    const courts = [{ id: 5, name: "Sân 5", isActive: true, sport }];
    const [c] = buildCourts(courts, [row()], new Map(), demo([]));
    expect(c?.bookings[0]?.customer.contactMasked).toBe(true);
  });
});
