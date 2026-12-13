import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, CancelActor, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getDash } from "../../../test/dashboardFixtures";
import { getList } from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ExportWorld,
  D1,
  D31,
  NOW_EXPORT,
  bookingRow,
  exportApp,
  exportWorld,
  getExport,
  insertBookings,
  startOf,
} from "../../../test/exportFixtures";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createVenue,
  uid,
} from "../../../test/venueFixtures";
import { allText, loadWorkbook, sheetRows, unzipParts } from "../../../test/xlsx";
import { exportLock } from "./exports.lock";

// excel-export nhóm G (demo – Q5), H (lỗi tham số, cụm), TC-F19/F20 (khoảng rỗng) – Int.
// DEMO_READONLY_EMAILS và danh sách tài khoản seed được thay bằng giá trị của lần chạy (vi.mock) và
// đổi được giữa các test để kiểm cả nhánh "chế độ demo tắt" / "demo bật nhưng chưa seed".
const state = vi.hoisted(() => ({ demoEmails: [] as string[], seedEmails: [] as string[] }));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  const env = { ...original.env };
  Object.defineProperty(env, "DEMO_READONLY_EMAILS", {
    get: () => state.demoEmails,
    enumerable: true,
  });
  return { ...original, env };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: state.seedEmails }));

const r = () => uid();
const DEMO_ADMIN = `test-demo-admin-${r()}@test.local`;
const SEED_ADMIN = `test-seed-admin-${r()}@test.local`;
const seedMail = (n: number) => `test-seed-khach${n}-${r()}@test.local`;

let w: ExportWorld;
let venue: { id: number; slug: string; name: string };
let court: { id: number };
let demoCookie: string;
let seedAdminCookie: string;
let seedUsers: Array<{ id: number; email: string }>;
let realUsers: Array<{ id: number; name: string; email: string }>;
let canaryAdmin: { id: number };
const PAID = [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];

const withEmail = async (role: Role, email: string, name: string, phone: string | null = null) => {
  const c = await createCustomer({ role, name, phone });
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email } });
  return { user, cookie: await cookieFor(user) };
};

// Khách "thật" có email canary-real-* KHÔNG mang tiền tố test- nên cleanupVenueData không xoá được;
// để lại thì bảng users phình dần và index tìm khách bị bỏ qua (TC-118 của people.query). Xoá cả
// dữ liệu phụ thuộc, cả đầu lẫn cuối file (dọn luôn phần còn sót của lần chạy hỏng).
const cleanupCanaryUsers = async () => {
  const where = { email: { startsWith: "canary-real-" } };
  await prisma.chatConversation.deleteMany({ where: { customer: where } });
  await prisma.task.deleteMany({ where: { OR: [{ createdBy: where }, { assignee: where }] } });
  await deleteBookings({ where: { user: where } });
  await prisma.recurringBooking.deleteMany({ where: { user: where } });
  await prisma.user.deleteMany({ where });
};

const demoOn = () => {
  state.demoEmails.splice(0, state.demoEmails.length, DEMO_ADMIN);
  state.seedEmails.splice(0, state.seedEmails.length, ...seedUsers.map((u) => u.email), SEED_ADMIN);
};
const demoOff = () => {
  state.demoEmails.splice(0);
  state.seedEmails.splice(0);
};

const read = async (
  cookie: string,
  query: Record<string, unknown>,
  target?: Parameters<typeof getExport>[2],
) => {
  const res = await getExport(cookie, query, target);
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
  const wb = await loadWorkbook(res.body);
  return {
    res,
    wb,
    info: sheetRows(wb, "Thông tin"),
    daily: sheetRows(wb, "Doanh thu theo ngày"),
    venues: sheetRows(wb, "Doanh thu theo cụm"),
    sports: sheetRows(wb, "Doanh thu theo môn"),
    occupancy: sheetRows(wb, "Lấp đầy theo khung giờ"),
    list: sheetRows(wb, "Danh sách đơn"),
  };
};
const data = (rows: unknown[][]) => rows.slice(1);
const last = <T>(rows: T[]): T => rows[rows.length - 1] as T;
const ids = (list: unknown[][]) => data(list).map((x) => Number(x[0]));
const Q = () => ({ from: D1, to: D31, venueId: venue.id });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupCanaryUsers();
  await cleanupVenueData();
  w = await exportWorld();
  const v = await createVenue({ name: `QA Demo ${r()}`, openTime: "06:00", closeTime: "22:00" });
  venue = v;
  court = await createCourt(v.id, w.sport.id, { name: "Sân D1" });

  seedUsers = [];
  for (let n = 1; n <= 3; n++) {
    const u = await withEmail(Role.CUSTOMER, seedMail(n), `Nguyễn Khách Mẫu ${n}`, `090000000${n}`);
    seedUsers.push({ id: u.user.id, email: u.user.email });
  }
  realUsers = [];
  for (let n = 1; n <= 3; n++) {
    const u = await withEmail(
      Role.CUSTOMER,
      `canary-real-${n}-mail-${r()}@test.local`,
      `Nguyễn Khách Thật CANARY-REAL-${n}`,
      `CANARY-PHONE-${n}`,
    );
    realUsers.push({ id: u.user.id, name: u.user.name, email: u.user.email });
  }
  demoCookie = (await withEmail(Role.ADMIN, DEMO_ADMIN, "Quản lý Demo")).cookie;
  seedAdminCookie = (await withEmail(Role.ADMIN, SEED_ADMIN, "Quản lý Seed")).cookie;
  canaryAdmin = (
    await withEmail(Role.ADMIN, `test-canary-admin-${r()}@test.local`, "CANARY-ADMIN-NAME")
  ).user;

  // Mỗi khách một ngày riêng, đủ trạng thái; đơn khách thật có lý do huỷ chứa canary
  const statuses = [
    [BookingStatus.CONFIRMED, 100_000],
    [BookingStatus.CONFIRMED, 100_000],
    [BookingStatus.CHECKED_IN, 50_000],
    [BookingStatus.PENDING, 30_000],
    [BookingStatus.CANCELLED, 20_000],
  ] as const;
  const rows = [];
  let day = 1;
  for (const [group, users, mult] of [
    ["seed", seedUsers, 1],
    ["real", realUsers, 10],
  ] as const) {
    for (const u of users) {
      for (const [k, [status, price]] of statuses.entries()) {
        rows.push({
          ...bookingRow({
            userId: u.id,
            courtId: court.id,
            date: `2026-12-${String(day).padStart(2, "0")}`,
            time: `${String(8 + k).padStart(2, "0")}:00`,
            status,
            price: price * mult,
          }),
          ...(status === BookingStatus.CANCELLED
            ? {
                cancelledBy: CancelActor.ADMIN,
                cancelledById: canaryAdmin.id,
                cancelReason: group === "real" ? `CANARY-REAL-REASON-${u.id}` : "Khách báo bận",
              }
            : {}),
        });
      }
      day += 1;
    }
  }
  await insertBookings(rows);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_EXPORT);
  demoOn();
});
afterEach(() => {
  vi.useRealTimers();
  exportLock.reset();
  demoOff();
});
afterAll(async () => {
  demoOff();
  try {
    await cleanupVenueData();
    await cleanupCanaryUsers();
  } finally {
    await prisma.$disconnect();
  }
});

const seedIdSet = () => new Set(seedUsers.map((u) => u.id));
const orderOwners = async (orderIds: number[]) =>
  (
    await prisma.booking.findMany({ where: { id: { in: orderIds } }, select: { userId: true } })
  ).map((b) => b.userId);

describe("excel-export TC-G01..G07: Quản lý demo chỉ thấy dữ liệu của khách seed", () => {
  it("TC-G01/G02: sheet 6 chỉ có đơn khách seed; không có canary ở bất kỳ phần nào của file", async () => {
    const f = await read(demoCookie, Q());
    const owners = await orderOwners(ids(f.list));
    expect(owners).toHaveLength(15); // 3 khách seed × 5 đơn
    expect(owners.every((id) => seedIdSet().has(id))).toBe(true);
    const parts = await unzipParts(f.res.body);
    const everything = Object.entries(parts)
      .map(([k, v]) => `${k}\n${v}`)
      .join("\n");
    expect(everything).not.toContain("CANARY");
    expect(allText(f.wb)).not.toContain("CANARY");
    expect(allText(f.wb)).toContain("Nguyễn Khách Mẫu 1");
  });

  it("TC-G03/G07: tổng doanh thu = số tính tay của khách seed, khác Quản lý thường; số đơn khớp", async () => {
    const seedPaid = await prisma.booking.findMany({
      where: {
        courtId: court.id,
        userId: { in: seedUsers.map((u) => u.id) },
        status: { in: PAID },
      },
    });
    const expected = seedPaid.reduce((a, b) => a + Number(b.totalPrice), 0);
    expect(expected).toBe(3 * 250_000);
    const demo = await read(demoCookie, Q());
    expect([Number(last(demo.daily)[2]), Number(last(demo.daily)[3])]).toEqual([9, expected]);
    expect([Number(last(demo.venues)[2]), Number(last(demo.venues)[3])]).toEqual([9, expected]);
    expect([Number(last(demo.sports)[1]), Number(last(demo.sports)[2])]).toEqual([9, expected]);
    const normal = await read(w.QL.cookie, Q());
    expect(Number(last(normal.daily)[3])).toBe(expected * 11); // 250k × 3 seed + 2.500k × 3 real = × 11
    expect(Number(last(normal.daily)[3])).not.toBe(Number(last(demo.daily)[3]));
    // TC-G07: số đơn ở Thông tin = số dòng = đơn seed
    const count = String(demo.info.find((x) => String(x[0]).startsWith("Số đơn"))?.[1]);
    expect(count).toBe("15 đơn");
    expect(data(demo.list)).toHaveLength(15);
    expect(data(normal.list)).toHaveLength(30);
  });

  it("TC-G04: phút đã đặt chỉ từ đơn seed (PENDING có tính, CANCELLED không); sức chứa bằng nhau", async () => {
    const q = { from: "2026-12-01", to: "2026-12-09", venueId: venue.id };
    const demo = await read(demoCookie, q);
    const normal = await read(w.QL.cookie, q);
    const d = data(demo.occupancy);
    const n = data(normal.occupancy);
    expect(d).toHaveLength(n.length);
    d.slice(0, -1).forEach((line, i) => {
      const other = n[i]!;
      expect(line[2], `sức chứa ${line[0]}`).toBe(other[2]);
      expect(Number(line[1])).toBeLessThanOrEqual(Number(other[1]));
      expect(Number(line[3])).toBeLessThanOrEqual(Number(other[3]));
    });
    // 3 khách seed × (CONFIRMED×2 + CHECKED_IN + PENDING) = 4 đơn 60 phút = 12 đơn; khung 08..11
    const seedBooked = d.slice(0, -1).reduce((a, line) => a + Number(line[1]), 0);
    expect(seedBooked).toBe(12 * 60);
    expect(n.slice(0, -1).reduce((a, line) => a + Number(line[1]), 0)).toBe(24 * 60);
  });

  it("TC-G05: q khớp họ tên / email / SĐT khách thật → 0 dòng; chung → chỉ đơn seed", async () => {
    const real = realUsers[0]!;
    const realPhone = "CANARY-PHONE-1";
    for (const q of [real.name, real.email, realPhone]) {
      const f = await read(demoCookie, { ...Q(), q });
      expect(data(f.list), q).toHaveLength(0);
      expect(String(f.info.find((x) => String(x[0]).startsWith("Số đơn"))?.[1])).toBe("0 đơn");
    }
    const common = await read(demoCookie, { ...Q(), q: "Nguyễn" });
    expect(data(common.list)).toHaveLength(15);
    const seedName = await read(demoCookie, { ...Q(), q: "Nguyễn Khách Mẫu 2" });
    expect(data(seedName.list)).toHaveLength(5);
    const normalCommon = await read(w.QL.cookie, { ...Q(), q: "Nguyễn" });
    expect(data(normalCommon.list)).toHaveLength(30);
  });

  it("TC-G06: ghi chú demo chỉ có ở Quản lý demo", async () => {
    const demo = await read(demoCookie, Q());
    const normal = await read(w.QL.cookie, Q());
    expect(allText(demo.wb)).toContain("Bản demo: chỉ dữ liệu mẫu");
    expect(allText(normal.wb)).not.toContain("Bản demo");
  });

  it("TC-G12: cụm / môn không có đơn seed vẫn có dòng 0 ₫", async () => {
    const f = await read(demoCookie, { from: D1, to: D31 });
    const venueLine = data(f.venues).find((x) => x[0] === venue.name);
    expect(venueLine?.slice(2)).toEqual([9, 750_000]);
    const empty = data(f.venues).find((x) => x[0] === w.E.name);
    expect(empty?.slice(2)).toEqual([0, 0]); // cụm đang hoạt động, không đơn
    expect(data(f.sports).some((x) => x[0] === w.sport2.name && x[2] === 0)).toBe(true); // môn có sân con, 0 đơn
    expect(data(f.sports).some((x) => x[0] === w.sport3.name)).toBe(false); // môn chưa có sân con nào
  });

  it("TC-G14: kết hợp bộ lọc vẫn trong phạm vi seed, đúng thứ tự", async () => {
    const f = await read(demoCookie, {
      ...Q(),
      courtId: court.id,
      status: "CANCELLED",
      sort: "start_desc",
    });
    const rows = data(f.list);
    expect(rows).toHaveLength(3);
    expect(rows.every((x) => x[12] === "Đã huỷ")).toBe(true);
    const owners = await orderOwners(ids(f.list));
    expect(owners.every((id) => seedIdSet().has(id))).toBe(true);
    const days = rows.map((x) => (x[1] as Date).getTime());
    expect(days).toEqual([...days].sort((a, b) => b - a));
  });

  it("TC-G15: đơn seed do Quản lý thật huỷ: demo ghi 'Quản lý', thường ghi kèm tên", async () => {
    const demo = await read(demoCookie, Q());
    const normal = await read(w.QL.cookie, Q());
    const cancelled = (rows: unknown[][]) => data(rows).filter((x) => x[12] === "Đã huỷ");
    expect(new Set(cancelled(demo.list).map((x) => x[18]))).toEqual(new Set(["Quản lý"]));
    expect(allText(demo.wb)).not.toContain("CANARY-ADMIN-NAME");
    expect(allText(normal.wb)).toContain("Quản lý CANARY-ADMIN-NAME");
  });

  it("TC-G16: không có mật khẩu, tokenVersion, id người dùng nội bộ", async () => {
    for (const cookie of [w.QL.cookie, demoCookie]) {
      const f = await read(cookie, Q());
      const parts = await unzipParts(f.res.body);
      const all = Object.values(parts).join("\n");
      expect(all).not.toMatch(/\$2[aby]\$/);
      expect(all.toLowerCase()).not.toContain("tokenversion");
      expect(all.toLowerCase()).not.toContain("passwordhash");
      expect(f.list[0]).not.toContain("userId");
    }
  });
});

describe("excel-export TC-G08/G09/G10/G11: phạm vi demo", () => {
  it("TC-G08: maxRows đếm theo phạm vi demo, không lộ số đơn thật", async () => {
    const app = exportApp({ maxRows: 15 });
    expect((await getExport(demoCookie, Q(), app)).status).toBe(200); // 15 đơn seed
    const normal = await getExport(w.QL.cookie, Q(), app); // 30 đơn
    expect(normal.status).toBe(422);
    expect(normal.body.error.code).toBe("EXPORT_TOO_LARGE");
    const tight = await getExport(demoCookie, Q(), exportApp({ maxRows: 14 }));
    expect(tight.status).toBe(422);
    expect(JSON.stringify(tight.body)).not.toMatch(/\b30\b/);
  });

  it("TC-G09: demo bật nhưng chưa seed → 200, 0 đơn, đủ ngày với 0, không câu IN ()", async () => {
    state.seedEmails.splice(0);
    const f = await read(demoCookie, Q());
    expect(data(f.list)).toHaveLength(0);
    expect(data(f.daily)).toHaveLength(32); // 31 ngày + Tổng
    expect(data(f.daily).every((x) => Number(x[3]) === 0)).toBe(true);
    const mine = data(f.venues).find((x) => x[0] === venue.name);
    expect(mine?.slice(2)).toEqual([0, 0]);
    expect(f.occupancy.length).toBeGreaterThan(2);
    expect(
      data(f.occupancy)
        .slice(0, -1)
        .every((x) => Number(x[1]) === 0),
    ).toBe(true);
  });

  it("TC-G10: cả email trong DEMO_READONLY_EMAILS và Quản lý seed (H-1) đều bị lọc", async () => {
    for (const cookie of [demoCookie, seedAdminCookie]) {
      const f = await read(cookie, Q());
      expect(data(f.list)).toHaveLength(15);
      expect(allText(f.wb)).not.toContain("CANARY");
    }
  });

  it("TC-G11: Quản lý thường không bị lọc dù DEMO_READONLY_EMAILS có giá trị; demo tắt thì mọi Quản lý đủ dữ liệu", async () => {
    let f = await read(w.QL.cookie, Q());
    expect(data(f.list)).toHaveLength(30);
    expect(allText(f.wb)).not.toContain("Bản demo");
    demoOff();
    for (const cookie of [demoCookie, seedAdminCookie, w.QL.cookie]) {
      f = await read(cookie, Q());
      expect(data(f.list)).toHaveLength(30);
      expect(allText(f.wb)).not.toContain("Bản demo");
    }
  });

  it("TC-G13: danh sách đơn và tổng quan của Quản lý demo không đổi", async () => {
    const list = await getList(demoCookie, { ...Q(), from: D1, to: D31 });
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(30); // vẫn thấy đơn khách thật
    const real = (
      list.body.data as Array<{ customer: { phone: string | null; contactMasked: boolean } }>
    ).filter((i) => i.customer.contactMasked);
    expect(real.length).toBeGreaterThan(0);
    expect(real.every((i) => !String(i.customer.phone).includes("CANARY-PHONE"))).toBe(true);
    const dash = await getDash("revenue", demoCookie, { venueId: venue.id });
    const month = dash.body.data.periods.find((p: { key: string }) => p.key === "month");
    expect(month.count).toBe(18); // mọi đơn đã xác nhận / nhận sân của cụm (khách thật + seed)
  });
});

describe("excel-export TC-H01..H10: lỗi tham số, cụm, ký tự lạ", () => {
  it("TC-H01: cụm không tồn tại → 404 VENUE_NOT_FOUND (JSON), khoá nhả", async () => {
    const res = await getExport(w.QL.cookie, { ...Q(), venueId: 2_000_000_000 });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({
      code: "VENUE_NOT_FOUND",
      message: "Không tìm thấy cụm sân",
    });
    expect(exportLock.size).toBe(0);
    expect((await getExport(w.QL.cookie, Q())).status).toBe(200);
  });

  it("TC-H02: cụm ngừng hoạt động xuất được", async () => {
    const res = await getExport(w.QL.cookie, { from: D1, to: D31, venueId: w.X.id });
    expect(res.status).toBe(200);
    const wb = await loadWorkbook(res.body);
    const venues = sheetRows(wb, "Doanh thu theo cụm");
    expect(venues[1]?.[1]).toBe("Ngừng hoạt động");
    expect(venues).toHaveLength(3);
  });

  it("TC-H03: courtId không tồn tại / thuộc cụm khác → cùng kết quả với danh sách đơn", async () => {
    for (const courtId of [2_000_000_000, w.B1.id]) {
      const q = { ...Q(), courtId };
      const list = await getList(w.QL.cookie, q);
      const f = await read(w.QL.cookie, q);
      expect(data(f.list)).toHaveLength(list.body.meta.total);
      expect(list.body.meta.total).toBe(0);
    }
  });

  it("TC-H04/H10: tham số sai, lặp, lạ → 400 JSON tiếng Việt", async () => {
    const cases: Array<[Record<string, unknown> | string, string]> = [
      [{ from: "2026-12-05", to: "2026-12-04" }, "Ngày kết thúc phải từ ngày bắt đầu trở đi"],
      [{ from: "2026-10-01", to: "2027-01-01" }, "Chỉ xuất tối đa 92 ngày một lần"],
      [{ from: "1999-12-31", to: "2000-01-02" }, "Ngày không hợp lệ"],
      [{ to: D31 }, "Chọn khoảng ngày cần xuất"],
      [{ ...Q(), id: 1 }, "Tham số không hỗ trợ khi xuất Excel"],
      [`from=${D1}&to=${D31}&venueId=1&venueId=2`, ""],
      [`from=${D1}&to=${D31}&status=CONFIRMED&status=CANCELLED`, ""],
      [`from=${D1}&from=${D1}&to=${D31}`, ""],
    ];
    for (const [query, message] of cases) {
      const res = await getExport(w.QL.cookie, query);
      expect(res.status, JSON.stringify(query)).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      if (message) {
        expect(
          (res.body.error.details as Array<{ message: string }>).map((d) => d.message),
        ).toContain(message);
      }
    }
  });

  it("TC-H05: đúng 92 ngày → 200 đủ dòng; 93 ngày → 400", async () => {
    const ok = await read(w.QL.cookie, { from: "2026-10-01", to: "2026-12-31" });
    expect(data(ok.daily)).toHaveLength(93); // 92 ngày + Tổng
    expect((await getExport(w.QL.cookie, { from: "2026-10-01", to: "2027-01-01" })).status).toBe(
      400,
    );
  });

  it("TC-H06: q có ký tự đặc biệt không gây lỗi SQL; % và _ như danh sách đơn", async () => {
    for (const q of [
      "%%",
      "__",
      "\\\\",
      "''",
      '"; DROP TABLE bookings; --',
      "' OR 1=1 --",
      "😀😀",
      "\t\t",
      "=1+1",
    ]) {
      const res = await getExport(w.QL.cookie, { ...Q(), q });
      const list = await getList(w.QL.cookie, { ...Q(), q });
      expect(res.status, q).toBe(list.status === 200 ? 200 : 400);
      if (res.status === 200) {
        const f = await loadWorkbook(res.body);
        expect(sheetRows(f, "Danh sách đơn").length - 1, q).toBe(list.body.meta.total);
      }
    }
    expect(await prisma.booking.count({ where: { courtId: court.id } })).toBe(30);
  });

  it("TC-H07: tên file có slug cụm; slug độc không phá header", async () => {
    const ok = await getExport(w.QL.cookie, Q());
    expect(ok.headers["content-disposition"]).toContain(
      `filename="bao-cao-dat-san_${venue.slug}_${D1}_${D31}.xlsx"`,
    );
    const original = venue.slug;
    await prisma.venue.update({
      where: { id: venue.id },
      data: { slug: `qa-${uid()}\r\nSet-Cookie: x=1` },
    });
    try {
      const res = await getExport(w.QL.cookie, Q());
      expect(res.status).toBe(200);
      expect(res.headers["set-cookie"]).toBeUndefined();
      expect(res.headers["content-disposition"]).toMatch(
        /^attachment; filename="[a-z0-9_.-]+\.xlsx"; filename\*=UTF-8''[a-z0-9_.-]+\.xlsx$/,
      );
    } finally {
      await prisma.venue.update({ where: { id: venue.id }, data: { slug: original } });
    }
  });
});

describe("excel-export TC-F19/F20: khoảng không có đơn", () => {
  it("TC-F19: một ngày, q không khớp → chỉ dòng tiêu đề, tổng 0, vẫn đủ sheet", async () => {
    const f = await read(w.QL.cookie, {
      from: "2026-12-05",
      to: "2026-12-05",
      venueId: w.A.id,
      q: "zzzz-khong-ai",
    });
    expect(f.list).toHaveLength(1);
    expect(f.info.find((x) => String(x[0]).startsWith("Số đơn"))?.[1]).toBe("0 đơn");
    expect(f.daily).toHaveLength(3); // tiêu đề + 1 ngày + Tổng
    expect(last(f.daily).slice(2)).toEqual([0, 0]);
    const lineA = data(f.venues).find((x) => x[0] === w.A.name);
    expect(lineA?.slice(2)).toEqual([0, 0]);
    expect(last(f.venues).slice(2)).toEqual([0, 0]);
    expect(f.occupancy.length).toBe(1 + 16 + 1); // tiêu đề + 06..21 + Trung bình
    const parts = await unzipParts(f.res.body);
    expect(parts["xl/worksheets/sheet6.xml"]).toMatch(/state="frozen"/);
    expect(parts["xl/worksheets/sheet6.xml"]).toContain('<autoFilter ref="A1:T1"');
  });

  it("TC-F20: 92 ngày quá khứ không có đơn → 92 dòng toàn 0", async () => {
    const f = await read(w.QL.cookie, { from: "2000-01-01", to: "2000-04-01" });
    expect(data(f.daily)).toHaveLength(93);
    expect(data(f.daily).every((x) => (x[2] === 0 && x[3] === 0) || x[0] === "Tổng")).toBe(true);
    expect(last(f.daily).slice(2)).toEqual([0, 0]);
    expect(f.list).toHaveLength(1);
  });
});

// Dùng startOf để tránh cảnh báo import không dùng khi sửa fixture
void startOf;
