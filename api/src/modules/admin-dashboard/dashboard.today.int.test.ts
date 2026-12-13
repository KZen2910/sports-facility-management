import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { toDbDate } from "../../utils/time";
import {
  type DashboardWorld,
  N0,
  dashboardWorld,
  getDash,
  mkB,
  plus,
  vn,
  wipeVenueBookings,
  DAY,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-dashboard TC-020..TC-027: GET /api/admin/dashboard/today (US-02, BR-05, BR-10, design 2.4)

// Quản lý demo (TC-025): chế độ demo bật với email QLD
const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

let w: DashboardWorld;
const { CONFIRMED: C, CHECKED_IN: I, CANCELLED: X, PENDING: P } = BookingStatus;

type Upcoming = {
  id: number;
  startAt: string;
  endAt: string;
  startTime: string;
  endTime: string;
  status: string;
  venue: { id: number; name: string };
  court: { id: number; name: string };
  customerName: string;
};
type Body = {
  data: {
    date: string;
    counts: { playing: number; checkedIn: number; created: number; cancelled: number };
    upcoming: Upcoming[];
  };
  meta: { serverTime: string };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  await prisma.user.update({ where: { id: w.QLD.user.id }, data: { email: DEMO_ADMIN } });
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await wipeVenueBookings([w.A.id, w.B.id, w.X.id, w.E.id]);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const td = async (query: Record<string, unknown> = {}, user = w.QL.user): Promise<Body> => {
  const res = await getDash("today", await cookieFor(user), query);
  expect(res.status).toBe(200);
  expect(res.headers["cache-control"]).toBe("no-store");
  return res.body as Body;
};
const tdA = () => td({ venueId: w.A.id });

const today = (time: string) => vn("2026-11-26", time);
let courtTurn = 0;
// Đơn hôm nay trên A1 / A2 luân phiên (dữ liệu đếm không cần tránh trùng giờ, chỉ cho dễ đọc)
const mk = (
  startAt: Date,
  status: BookingStatus = C,
  extra: { createdAt?: Date; cancelledAt?: Date | null; courtId?: number } = {},
) =>
  mkB({
    userId: w.KA.user.id,
    courtId: extra.courtId ?? (courtTurn++ % 2 === 0 ? w.A1.id : w.A2.id),
    startAt,
    status,
    ...(extra.createdAt ? { createdAt: extra.createdAt } : {}),
    ...(extra.cancelledAt !== undefined ? { cancelledAt: extra.cancelledAt } : {}),
  });

describe("admin-dashboard TC-020: ví dụ AC-02.1 (8 / 3 / 5 / 2)", () => {
  it("4 số theo BR-05", async () => {
    const createdToday = today("08:15");
    // 8 đơn chưa huỷ chơi hôm nay: 3 I, 4 C, 1 P; 2 trong số đó tạo hôm nay
    for (const t of ["06:00", "07:00", "08:00"]) await mk(today(t), I);
    await mk(today("12:00"), C, { createdAt: createdToday });
    await mk(today("13:00"), C, { createdAt: createdToday });
    await mk(today("14:00"), C);
    await mk(today("15:00"), C);
    await mk(today("16:00"), P);
    // tạo hôm nay, chơi tuần sau
    await mk(vn("2026-12-02", "18:00"), C, { createdAt: createdToday });
    await mk(vn("2026-12-03", "18:00"), C, { createdAt: createdToday });
    // tạo hôm nay, huỷ hôm nay, chơi 05/12
    await mk(vn("2026-12-05", "18:00"), X, {
      createdAt: createdToday,
      cancelledAt: today("09:00"),
    });
    // huỷ hôm nay, chơi hôm nay (tạo trước)
    await mk(today("18:00"), X, { cancelledAt: today("09:30") });
    // huỷ hôm qua, chơi hôm nay
    await mk(today("19:00"), X, { cancelledAt: vn("2026-11-25", "20:00") });

    const b = await tdA();
    expect(b.data.date).toBe("2026-11-26");
    expect(b.data.counts).toEqual({ playing: 8, checkedIn: 3, created: 5, cancelled: 2 });
    expect(b.meta.serverTime).toBe("2026-11-26T03:00:00.000Z");
  });
});

describe("admin-dashboard TC-021: biên created_at / cancelled_at sát nửa đêm VN", () => {
  it("chỉ mốc trong [25/11 17:00Z, 26/11 17:00Z) được đếm", async () => {
    const far = vn("2026-12-20", "18:00"); // ngày chơi ngoài hôm nay
    const marks = [
      new Date("2026-11-25T16:59:59.999Z"),
      new Date("2026-11-25T17:00:00.000Z"),
      new Date("2026-11-26T16:59:59.999Z"),
      new Date("2026-11-26T17:00:00.000Z"),
    ];
    for (const [k, m] of marks.entries()) {
      await mk(plus(far, k * 2 * 3_600_000), C, { createdAt: m });
      await mk(plus(far, (k * 2 + 1) * 3_600_000), X, {
        createdAt: vn("2026-11-01", "08:00"),
        cancelledAt: m,
      });
    }
    const b = await tdA();
    expect(b.data.counts).toEqual({ playing: 0, checkedIn: 0, created: 2, cancelled: 2 });
  });
});

describe("admin-dashboard TC-022: định kỳ đếm từng buổi; Mới đặt mọi trạng thái", () => {
  it("chuỗi 4 buổi tạo hôm nay (buổi 1 hôm nay) + 1 đơn P tạo hôm nay chơi hôm nay", async () => {
    const before = (await tdA()).data.counts;
    const createdAt = today("09:00");
    const series = await prisma.recurringBooking.create({
      data: {
        userId: w.KA.user.id,
        courtId: w.A1.id,
        dayOfWeek: 4,
        startTime: "18:00",
        endTime: "19:00",
        startDate: toDbDate("2026-11-26"),
        weeks: 4,
        createdAt,
      },
    });
    for (let k = 0; k < 4; k++) {
      await mkB({
        userId: w.KA.user.id,
        courtId: w.A1.id,
        startAt: plus(today("18:00"), k * 7 * DAY),
        recurringId: series.id,
        createdAt,
      });
    }
    await mk(today("20:00"), P, { createdAt, courtId: w.A2.id });
    const after = (await tdA()).data.counts;
    expect(after.created - before.created).toBe(5);
    expect(after.playing - before.playing).toBe(2);
    expect(after.checkedIn - before.checkedIn).toBe(0);
  });
});

describe("admin-dashboard TC-023: Sắp diễn ra", () => {
  it("≤ 5 đơn, startAt ≥ now, chưa huỷ / chưa nhận sân, sắp startAt, id", async () => {
    const ids: Record<string, number> = {};
    const add = async (
      label: string,
      startAt: Date,
      status: BookingStatus = C,
      courtId = w.A1.id,
    ) => {
      ids[label] = (await mk(startAt, status, { courtId })).id;
    };
    await add("09", today("09:00"));
    await add("10", today("10:00")); // đúng N0
    await add("11", today("11:00"), I);
    await add("12", today("12:00"), P);
    await add("13", today("13:00"));
    await add("14", today("14:00"));
    await add("15", today("15:00"));
    await add("16a", today("16:00"));
    await add("16b", today("16:00"), C, w.A2.id);
    await add("17", today("17:00"), X);
    await add("tomorrow", vn("2026-11-27", "06:00"));

    const b = await tdA();
    expect(b.data.upcoming.map((u) => u.id)).toEqual(
      ["10", "12", "13", "14", "15"].map((k) => ids[k]),
    );
    expect(b.data.upcoming[1]?.status).toBe("PENDING");

    vi.setSystemTime(today("15:30"));
    const later = await tdA();
    expect(later.data.upcoming.map((u) => u.id)).toEqual([ids["16a"], ids["16b"]]);
  });
});

describe("admin-dashboard TC-024: hình dạng dòng, 24:00", () => {
  it("đơn cụm B 23:00–24:00 của KA", async () => {
    const d = await mkB({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: today("23:00"),
      endAt: vn("2026-11-26", "24:00"),
    });
    const b = await td({ venueId: w.B.id });
    expect(b.data.upcoming).toEqual([
      {
        id: d.id,
        startAt: "2026-11-26T16:00:00.000Z",
        endAt: "2026-11-26T17:00:00.000Z",
        startTime: "23:00",
        endTime: "24:00",
        status: "CONFIRMED",
        venue: { id: w.B.id, name: w.B.name },
        court: { id: w.B1.id, name: "Sân 1" },
        customerName: "Nguyễn Văn An",
      },
    ]);
  });
});

describe("admin-dashboard TC-025: không lộ liên hệ khách (BR-10)", () => {
  it("QL và Quản lý demo: JSON không có email, SĐT, userId, passwordHash", async () => {
    await mk(today("18:00"));
    for (const user of [w.QL.user, { ...w.QLD.user, email: DEMO_ADMIN }]) {
      const b = await td({ venueId: w.A.id }, user);
      expect(b.data.upcoming).toHaveLength(1);
      expect(b.data.upcoming[0]?.customerName).toBe("Nguyễn Văn An");
      const json = JSON.stringify(b);
      expect(json).not.toContain(w.KA.user.email);
      expect(json).not.toContain("0912345678");
      expect(json).not.toMatch(/"userId"|"passwordHash"|"phone"|"email"/);
    }
  });
});

describe("admin-dashboard TC-026: rỗng, lọc cụm cả 4 số", () => {
  it("A không có đơn hôm nay; B có đủ 4 loại → A toàn 0", async () => {
    const createdAt = today("08:00");
    await mkB({ userId: w.KA.user.id, courtId: w.B1.id, startAt: today("18:00"), status: I });
    await mkB({ userId: w.KA.user.id, courtId: w.B1.id, startAt: today("19:00"), createdAt });
    await mkB({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: today("20:00"),
      status: X,
      cancelledAt: today("09:00"),
    });
    const a = await tdA();
    expect(a.data.counts).toEqual({ playing: 0, checkedIn: 0, created: 0, cancelled: 0 });
    expect(a.data.upcoming).toEqual([]);
    const b = await td({ venueId: w.B.id });
    expect(b.data.counts).toEqual({ playing: 2, checkedIn: 1, created: 1, cancelled: 1 });
    expect(b.data.upcoming).toHaveLength(1);
  });

  it("cụm E (không sân con) → 0 và upcoming rỗng", async () => {
    const e = await td({ venueId: w.E.id });
    expect(e.data.counts).toEqual({ playing: 0, checkedIn: 0, created: 0, cancelled: 0 });
    expect(e.data.upcoming).toEqual([]);
  });
});

describe("admin-dashboard TC-027: đơn sân / cụm ngừng vẫn tính [Q-QA-02]", () => {
  it("A3 (sân ngừng) và X1 (cụm ngừng)", async () => {
    const a3 = await mk(today("18:00"), C, { courtId: w.A3.id });
    const x1 = await mk(today("18:00"), C, { courtId: w.X1.id });
    const a = await tdA();
    expect(a.data.counts.playing).toBe(1);
    expect(a.data.upcoming.map((u) => u.id)).toEqual([a3.id]);
    const x = await td({ venueId: w.X.id });
    expect(x.data.counts.playing).toBe(1);
    expect(x.data.upcoming.map((u) => u.id)).toEqual([x1.id]);
    // Không lọc cụm: cả hai đều có trong danh sách (5 đơn đầu của toàn hệ thống từ bây giờ)
    const all = await td();
    const allIds = all.data.upcoming.map((u) => u.id);
    if (allIds.length < 5) expect(allIds).toEqual(expect.arrayContaining([a3.id, x1.id]));
  });
});
